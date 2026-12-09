import { AppConfig } from '../../config';
import { NAV_QUERIES } from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
  RemoteType,
} from '../job-provider.interface';
import {
  buildProviderFailure,
  httpGet,
  inferRemoteType,
} from '../provider-http.helper';

interface NavSource {
  uuid?: string;
  title?: string;
  businessName?: string;
  employer?: { name?: string };
  locationList?: Array<{ city?: string; country?: string; county?: string }>;
  generatedSearchMetadata?: { shortSummary?: string };
  properties?: {
    searchtagsai?: string[];
    searchtags?: Array<{ label?: string }>;
    workLanguage?: string[];
  };
  occupationList?: Array<{ level1?: string; level2?: string }>;
  published?: string;
}

interface NavResponse {
  hits?: {
    hits?: Array<{ _source?: NavSource }>;
  };
}

const API_URL = 'https://arbeidsplassen.nav.no/stillinger/api/search';
const PUBLIC_URL = 'https://arbeidsplassen.nav.no/stillinger/stilling';
const HITS_PER_QUERY = 50;
const QUERY_DELAY_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Arbeidsplassen is NAV's public job board (Norway). It exposes an
 * Elasticsearch-style search endpoint without authentication.
 */
export class NavNorwayProvider implements JobProvider {
  readonly name = 'Arbeidsplassen (Norway)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  private detectRemoteType(text: string): RemoteType {
    if (/\b(hybrid)\b/i.test(text)) return 'hybrid';
    if (/\b(remote|hjemmekontor|fjernarbeid)\b/i.test(text)) {
      return 'remote';
    }
    return inferRemoteType(text, 'onsite');
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, query] of NAV_QUERIES.entries()) {
        try {
          const data = await httpGet<NavResponse>(API_URL, timeoutMs, {
            params: { q: query, size: HITS_PER_QUERY },
          });

          for (const hit of data.hits?.hits ?? []) {
            const source = hit._source;
            const key = source?.uuid;
            if (!source || !key || !source.title || seen.has(key)) continue;
            seen.add(key);

            const address = source.locationList?.[0];
            const location =
              [address?.city, address?.country || 'Norway']
                .filter(Boolean)
                .join(', ') || 'Norway';
            const summary = source.generatedSearchMetadata?.shortSummary ?? '';
            const tags = [
              ...(source.properties?.searchtagsai ?? []),
              ...(source.properties?.searchtags ?? [])
                .map((tag) => tag.label)
                .filter((tag): tag is string => Boolean(tag)),
              source.occupationList?.[0]?.level2,
              'Norway',
            ].filter((tag): tag is string => Boolean(tag));
            const description =
              `${summary} ${(source.properties?.searchtagsai ?? []).join(' ')}`.trim();

            jobs.push({
              externalId: key,
              source: this.name,
              title: source.title,
              company:
                source.businessName || source.employer?.name || 'Unknown',
              location,
              remoteType: this.detectRemoteType(`${source.title} ${summary}`),
              url: `${PUBLIC_URL}/${key}`,
              applyUrl: `${PUBLIC_URL}/${key}`,
              description,
              tags,
              publishedAt: source.published
                ? new Date(source.published)
                : undefined,
            });
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < NAV_QUERIES.length - 1) {
          await delay(QUERY_DELAY_MS);
        }
      }

      if (jobs.length === 0 && lastError) {
        return buildProviderFailure(this.name, lastError);
      }

      return {
        source: this.name,
        status: 'ok',
        jobs,
        message:
          failedQueries > 0
            ? `${failedQueries}/${NAV_QUERIES.length} queries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

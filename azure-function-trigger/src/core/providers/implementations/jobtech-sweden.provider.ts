import { AppConfig } from '../../config';
import { JOBTECH_QUERIES } from '../../search-queries.config';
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

interface JobTechHit {
  id?: string;
  headline?: string;
  webpage_url?: string;
  description?: { text?: string };
  employer?: { name?: string; url?: string };
  workplace_model?: { label?: string | null };
  workplace_address?: { city?: string; country?: string };
  application_details?: { url?: string };
  publication_date?: string;
  occupation?: { label?: string };
  occupation_group?: { label?: string };
}

interface JobTechResponse {
  hits?: JobTechHit[];
}

const API_URL = 'https://jobsearch.api.jobtechdev.se/search';
const HITS_PER_QUERY = 50;
const QUERY_DELAY_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * JobTech Dev is Arbetsförmedlingen's open API for Swedish job postings.
 * It is the official source for Sweden and requires no key.
 */
export class JobTechSwedenProvider implements JobProvider {
  readonly name = 'JobTech (Sweden)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  private detectRemoteType(hit: JobTechHit): RemoteType {
    const model = hit.workplace_model?.label ?? '';
    const text = `${model} ${hit.headline ?? ''} ${hit.description?.text ?? ''}`;

    if (/\b(hybrid|hybridarbete)\b/i.test(model)) return 'hybrid';
    if (/\b(distans|distansarbete|hemifrån|remote)\b/i.test(model)) {
      return 'remote';
    }
    if (/\b(distans|distansarbete|hemifrån)\b/i.test(text)) return 'remote';

    return inferRemoteType(text, 'onsite');
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, query] of JOBTECH_QUERIES.entries()) {
        try {
          const data = await httpGet<JobTechResponse>(API_URL, timeoutMs, {
            params: { q: query, limit: HITS_PER_QUERY },
          });

          for (const hit of data.hits ?? []) {
            const key = hit.id || hit.webpage_url;
            if (!key || !hit.headline || seen.has(key)) continue;
            seen.add(key);

            const address = hit.workplace_address;
            const location =
              [address?.city, address?.country].filter(Boolean).join(', ') ||
              'Sweden';

            jobs.push({
              externalId: key,
              source: this.name,
              title: hit.headline,
              company: hit.employer?.name || 'Unknown',
              companyUrl: hit.employer?.url,
              location,
              remoteType: this.detectRemoteType(hit),
              url: hit.webpage_url || key,
              applyUrl: hit.application_details?.url || hit.webpage_url || key,
              description: hit.description?.text ?? '',
              tags: [
                hit.occupation?.label,
                hit.occupation_group?.label,
                'Sweden',
              ].filter((tag): tag is string => Boolean(tag)),
              publishedAt: hit.publication_date
                ? new Date(hit.publication_date)
                : undefined,
            });
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < JOBTECH_QUERIES.length - 1) {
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
            ? `${failedQueries}/${JOBTECH_QUERIES.length} queries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

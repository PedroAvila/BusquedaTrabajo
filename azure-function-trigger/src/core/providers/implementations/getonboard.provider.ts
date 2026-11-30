import { AppConfig } from '../../config';
import { GETONBOARD_QUERIES } from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import {
  buildProviderFailure,
  httpGet,
  inferRemoteType,
} from '../provider-http.helper';

interface GetOnBoardItem {
  id: string;
  attributes: {
    title: string;
    description?: string;
    functions?: string;
    projects?: string;
    desirable?: string;
    remote?: boolean;
    remote_zone?: string | null;
    country?: string;
    countries?: string[];
    published_at?: number;
    min_salary?: number;
    max_salary?: number;
    company?: {
      data?: {
        attributes?: {
          name?: string;
          web?: string;
        };
      };
    };
  };
  links?: {
    public_url?: string;
  };
}

interface GetOnBoardResponse {
  data?: GetOnBoardItem[];
}

const QUERY_DELAY_MS = 150;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GetOnBoardProvider implements JobProvider {
  readonly name = 'GetOnBoard';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  private mapJob(item: GetOnBoardItem): RawJobOffer {
    const attrs = item.attributes;
    const companyName = attrs.company?.data?.attributes?.name || 'Unknown';
    const companyUrl = attrs.company?.data?.attributes?.web || undefined;
    const postingUrl =
      item.links?.public_url || `https://www.getonbrd.com/jobs/${item.id}`;
    const countryText =
      attrs.countries
        ?.filter((country) => country && country.toLowerCase() !== 'remote')
        .join(', ') || attrs.country;
    const remoteSuffix = attrs.remote_zone || countryText;
    const location = attrs.remote
      ? remoteSuffix
        ? `Remote (${remoteSuffix})`
        : 'Remote'
      : countryText || 'LATAM';
    const salary =
      attrs.min_salary || attrs.max_salary
        ? `USD ${attrs.min_salary ?? '?'} - ${attrs.max_salary ?? '?'}`
        : undefined;
    const description = [
      attrs.description,
      attrs.functions,
      attrs.desirable,
      attrs.projects,
    ]
      .filter((part): part is string => Boolean(part))
      .join('\n');

    return {
      externalId: item.id,
      source: this.name,
      title: attrs.title,
      company: companyName,
      companyUrl,
      location,
      remoteType: attrs.remote
        ? 'remote'
        : inferRemoteType(location, 'unknown'),
      url: postingUrl,
      applyUrl: postingUrl,
      description,
      tags: ['GetOnBoard', 'LATAM'],
      publishedAt: attrs.published_at
        ? new Date(attrs.published_at * 1000)
        : undefined,
      salary,
    };
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, query] of GETONBOARD_QUERIES.entries()) {
        try {
          const data = await httpGet<GetOnBoardResponse>(
            'https://www.getonbrd.com/api/v0/search/jobs',
            timeoutMs,
            {
              params: {
                query,
                per_page: 50,
                expand: '["company"]',
              },
            },
          );

          for (const item of data.data ?? []) {
            if (!item.id || !item.attributes?.title) continue;
            if (seen.has(item.id)) continue;

            seen.add(item.id);
            jobs.push(this.mapJob(item));
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < GETONBOARD_QUERIES.length - 1) {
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
            ? `${failedQueries}/${GETONBOARD_QUERIES.length} queries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

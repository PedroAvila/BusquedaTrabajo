import { AppConfig } from '../../config';
import { buildJSearchQueries } from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface JSearchJob {
  job_id: string;
  job_title: string;
  employer_name?: string;
  employer_website?: string;
  job_publisher?: string;
  job_apply_link?: string;
  job_google_link?: string;
  job_description?: string;
  job_is_remote?: boolean;
  job_city?: string;
  job_country?: string;
  job_posted_at_datetime_utc?: string;
  job_min_salary?: number;
  job_max_salary?: number;
  job_salary_currency?: string;
}

interface JSearchResponse {
  data?: JSearchJob[];
}

const QUERY_DELAY_MS = 200;

const COUNTRY_NAMES: Record<string, string> = {
  US: 'USA',
  CA: 'Canada',
  GB: 'United Kingdom',
  IE: 'Ireland',
  DE: 'Germany',
  FR: 'France',
  SE: 'Sweden',
  NO: 'Norway',
  AU: 'Australia',
  MT: 'Malta',
  EE: 'Estonia',
  PL: 'Poland',
  PT: 'Portugal',
  ES: 'Spain',
  IT: 'Italy',
  NL: 'Netherlands',
  AT: 'Austria',
  BE: 'Belgium',
  CH: 'Switzerland',
  RS: 'Serbia',
  HU: 'Hungary',
  DK: 'Denmark',
};

function countryName(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return COUNTRY_NAMES[code.toUpperCase()] ?? code;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Optional RapidAPI JSearch aggregator covering LinkedIn, Indeed, Glassdoor and Computrabajo
 * without datacenter IP blocks when JSEARCH_API_KEY is configured.
 */
export class JSearchAggregatorProvider implements JobProvider {
  readonly name = 'JSearch (LinkedIn/Indeed/GoogleJobs)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return Boolean(this.config.jsearchApiKey);
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const apiKey = this.config.jsearchApiKey;
    if (!apiKey) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'JSEARCH_API_KEY not configured.',
      };
    }

    const timeoutMs = this.config.requestTimeoutMs;
    const queries = buildJSearchQueries(new Date());
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, query] of queries.entries()) {
        try {
          const res = await httpGet<JSearchResponse>(
            'https://jsearch.p.rapidapi.com/search',
            timeoutMs,
            {
              params: {
                query: query.text,
                ...(query.country ? { country: query.country } : {}),
                page: '1',
                num_pages: '1',
                // The country pool rotates every run; a 7-day window makes
                // sure a posting is not missed between two queries of the
                // same country. Fingerprints filter the overlap.
                date_posted: '7days',
                remote_jobs_only: 'true',
              },
              headers: {
                'x-rapidapi-key': apiKey,
                'x-rapidapi-host': 'jsearch.p.rapidapi.com',
              },
            },
          );

          for (const item of res.data ?? []) {
            const postingUrl =
              item.job_google_link || item.job_apply_link || '';
            if (!postingUrl) continue;

            const key = item.job_id || postingUrl;
            if (seen.has(key)) continue;
            seen.add(key);

            const salary =
              item.job_min_salary || item.job_max_salary
                ? `${item.job_salary_currency ?? 'USD'} ${item.job_min_salary ?? '?'} - ${item.job_max_salary ?? '?'}`
                : undefined;

            jobs.push({
              externalId: item.job_id,
              source: item.job_publisher
                ? `JSearch (${item.job_publisher})`
                : this.name,
              title: item.job_title,
              company: item.employer_name || 'Unknown',
              companyUrl: item.employer_website || undefined,
              location:
                [item.job_city, countryName(item.job_country)]
                  .filter(Boolean)
                  .join(', ') || 'Remote',
              remoteType: item.job_is_remote ? 'remote' : 'unknown',
              url: postingUrl,
              applyUrl: item.job_apply_link || postingUrl,
              description: item.job_description ?? '',
              tags: item.job_publisher ? [item.job_publisher] : [],
              publishedAt: item.job_posted_at_datetime_utc
                ? new Date(item.job_posted_at_datetime_utc)
                : undefined,
              salary,
            });
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < queries.length - 1) {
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
            ? `${failedQueries}/${queries.length} queries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

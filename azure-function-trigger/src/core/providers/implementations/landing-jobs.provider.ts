import { AppConfig } from '../../config';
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

interface LandingJob {
  id?: number;
  title?: string;
  url?: string;
  remote?: boolean;
  type?: string;
  locations?: Array<{ city?: string; country_code?: string }>;
  role_description?: string;
  main_requirements?: string;
  nice_to_have?: string;
  perks?: string;
  tags?: string[];
  published_at?: string;
  created_at?: string;
  gross_salary_low?: number;
  gross_salary_high?: number;
  currency_code?: string;
}

const API_URL = 'https://landing.jobs/api/v1/jobs';
const MAX_JOBS = 100;

const COUNTRY_NAMES: Record<string, string> = {
  PT: 'Portugal',
  ES: 'Spain',
  DE: 'Germany',
  FR: 'France',
  GB: 'United Kingdom',
  NL: 'Netherlands',
  PL: 'Poland',
  SE: 'Sweden',
  NO: 'Norway',
  IE: 'Ireland',
  EE: 'Estonia',
  MT: 'Malta',
  AU: 'Australia',
  CA: 'Canada',
  US: 'USA',
  BE: 'Belgium',
  AT: 'Austria',
  CH: 'Switzerland',
  IT: 'Italy',
};

function countryName(code: string | undefined): string {
  if (!code) return '';
  return COUNTRY_NAMES[code.toUpperCase()] ?? code;
}

function companyFromUrl(url: string): string {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('at');
    return (index >= 0 ? segments[index + 1] : undefined) || 'Unknown';
  } catch {
    return 'Unknown';
  }
}

/**
 * Landing.jobs is a Portugal-based tech board with a public JSON API.
 * It covers Portugal and remote roles from other European companies.
 */
export class LandingJobsProvider implements JobProvider {
  readonly name = 'Landing.jobs (Europe)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    try {
      const data = await httpGet<LandingJob[]>(API_URL, timeoutMs, {
        params: { limit: MAX_JOBS, remote: true },
      });

      const jobs: RawJobOffer[] = (Array.isArray(data) ? data : [])
        .slice(0, MAX_JOBS)
        .filter((item) => Boolean(item.title && item.url))
        .map((item) => {
          const location =
            (item.locations ?? [])
              .map((entry) =>
                [entry.city, countryName(entry.country_code)]
                  .filter(Boolean)
                  .join(', '),
              )
              .filter(Boolean)
              .join(' | ') || 'Remote';
          const description = [
            item.role_description,
            item.main_requirements,
            item.nice_to_have,
            item.perks,
          ]
            .filter((part): part is string => Boolean(part))
            .join('\n');
          const salary =
            item.gross_salary_low || item.gross_salary_high
              ? `${item.currency_code ?? 'EUR'} ${item.gross_salary_low ?? '?'} - ${item.gross_salary_high ?? '?'}`
              : undefined;

          return {
            externalId: String(item.id ?? item.url),
            source: this.name,
            title: item.title ?? '',
            company: companyFromUrl(item.url ?? ''),
            location,
            remoteType: item.remote
              ? 'remote'
              : inferRemoteType(`${location} ${description}`, 'onsite'),
            url: item.url ?? '',
            applyUrl: item.url,
            description,
            tags: [...(item.tags ?? []), 'Europe'],
            publishedAt: item.published_at
              ? new Date(item.published_at)
              : item.created_at
                ? new Date(item.created_at)
                : undefined,
            salary,
          };
        });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

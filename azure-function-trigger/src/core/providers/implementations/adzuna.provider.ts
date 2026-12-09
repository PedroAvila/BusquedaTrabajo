import { AppConfig } from '../../config';
import { ADZUNA_COUNTRIES, ADZUNA_QUERY } from '../../search-queries.config';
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

interface AdzunaJob {
  id?: string | number;
  title?: string;
  description?: string;
  redirect_url?: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  category?: { label?: string };
  salary_min?: number;
  salary_max?: number;
}

interface AdzunaResponse {
  results?: AdzunaJob[];
}

const COUNTRY_NAMES: Record<string, string> = {
  gb: 'United Kingdom',
  de: 'Germany',
  fr: 'France',
  nl: 'Netherlands',
  pl: 'Poland',
  au: 'Australia',
  ca: 'Canada',
  us: 'USA',
  es: 'Spain',
  it: 'Italy',
  at: 'Austria',
  be: 'Belgium',
  ch: 'Switzerland',
};

const RESULTS_PER_PAGE = 50;
const QUERY_DELAY_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Adzuna aggregates job boards per country and exposes a free API with
 * app_id/app_key. It covers most target countries (UK, DE, FR, PL, AU, CA,
 * US and several EU markets) and is skipped when credentials are missing.
 */
export class AdzunaProvider implements JobProvider {
  readonly name = 'Adzuna (Europe/US/CA/AU)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return Boolean(this.config.adzunaAppId && this.config.adzunaAppKey);
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    if (!this.isEnabled()) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'ADZUNA_APP_ID / ADZUNA_APP_KEY not configured.',
      };
    }

    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedCountries = 0;
    let lastError: unknown;

    try {
      for (const [index, country] of ADZUNA_COUNTRIES.entries()) {
        try {
          const data = await httpGet<AdzunaResponse>(
            `https://api.adzuna.com/v1/api/jobs/${country}/search/1`,
            timeoutMs,
            {
              params: {
                app_id: this.config.adzunaAppId,
                app_key: this.config.adzunaAppKey,
                results_per_page: RESULTS_PER_PAGE,
                what: ADZUNA_QUERY,
                sort_by: 'date',
                'content-type': 'application/json',
              },
            },
          );

          const countryName = COUNTRY_NAMES[country] ?? country.toUpperCase();

          for (const item of data.results ?? []) {
            const key = String(item.id ?? item.redirect_url ?? '');
            if (!key || !item.title || seen.has(key)) continue;
            seen.add(key);

            const location = [item.location?.display_name, countryName]
              .filter(Boolean)
              .join(', ');
            const description = item.description ?? '';
            const salary =
              item.salary_min || item.salary_max
                ? `${Math.round(item.salary_min ?? 0)} - ${Math.round(item.salary_max ?? 0)}`
                : undefined;

            jobs.push({
              externalId: key,
              source: `${this.name} ${countryName}`,
              title: item.title,
              company: item.company?.display_name || 'Unknown',
              location,
              remoteType: inferRemoteType(
                `${item.title} ${location} ${description}`,
                'onsite',
              ),
              url: item.redirect_url ?? '',
              applyUrl: item.redirect_url,
              description,
              tags: [item.category?.label, 'Adzuna', countryName].filter(
                (tag): tag is string => Boolean(tag),
              ),
              publishedAt: item.created ? new Date(item.created) : undefined,
              salary,
            });
          }
        } catch (error) {
          failedCountries++;
          lastError = error;
        }

        if (index < ADZUNA_COUNTRIES.length - 1) {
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
          failedCountries > 0
            ? `${failedCountries}/${ADZUNA_COUNTRIES.length} countries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

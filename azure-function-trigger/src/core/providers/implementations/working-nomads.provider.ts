import { AppConfig } from '../../config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface WorkingNomadsJob {
  url?: string;
  title?: string;
  description?: string;
  company_name?: string;
  category_name?: string;
  tags?: string;
  location?: string;
  pub_date?: string;
}

const API_URL = 'https://www.workingnomads.com/api/exposed_jobs/';
const MAX_JOBS = 100;

/**
 * Working Nomads publishes a public JSON feed of fully remote jobs, with a
 * strong presence of European companies hiring worldwide.
 */
export class WorkingNomadsProvider implements JobProvider {
  readonly name = 'Working Nomads';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    try {
      const data = await httpGet<WorkingNomadsJob[]>(API_URL, timeoutMs);

      const jobs: RawJobOffer[] = (Array.isArray(data) ? data : [])
        .slice(0, MAX_JOBS)
        .filter((item) => Boolean(item.title && item.url))
        .map((item) => ({
          externalId: item.url ?? '',
          source: this.name,
          title: item.title ?? '',
          company: item.company_name || 'Unknown',
          location: item.location || 'Remote',
          remoteType: 'remote' as const,
          url: item.url ?? '',
          applyUrl: item.url,
          description: item.description ?? '',
          tags: [
            ...(item.tags ?? '')
              .split(',')
              .map((tag) => tag.trim())
              .filter(Boolean),
            item.category_name,
          ].filter((tag): tag is string => Boolean(tag)),
          publishedAt: item.pub_date ? new Date(item.pub_date) : undefined,
        }));

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

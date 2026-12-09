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

interface ArbeitnowJob {
  slug?: string;
  company_name?: string;
  title?: string;
  description?: string;
  remote?: boolean;
  url?: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at?: number;
}

interface ArbeitnowResponse {
  data?: ArbeitnowJob[];
}

const API_URL = 'https://www.arbeitnow.com/api/job-board-api';
const MAX_JOBS = 100;

/**
 * Arbeitnow publishes a free JSON job board focused on Germany. Every offer
 * is mapped with ", Germany" in its location so the geo matcher can apply the
 * "remote outside Peru must explicitly accept Peru/LATAM" rule (ADR-0003).
 */
export class ArbeitnowProvider implements JobProvider {
  readonly name = 'Arbeitnow (Germany)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    try {
      const data = await httpGet<ArbeitnowResponse>(API_URL, timeoutMs);

      const jobs: RawJobOffer[] = (data.data ?? [])
        .slice(0, MAX_JOBS)
        .filter((item) => Boolean(item.title && item.url))
        .map((item) => {
          const baseLocation = item.location || 'Germany';
          const location = /germany|deutschland/i.test(baseLocation)
            ? baseLocation
            : `${baseLocation}, Germany`;
          const remoteType = item.remote
            ? 'remote'
            : inferRemoteType(
                `${item.location ?? ''} ${item.title ?? ''}`,
                'onsite',
              );

          return {
            externalId: item.slug || item.url || '',
            source: this.name,
            title: item.title ?? '',
            company: item.company_name || 'Unknown',
            location,
            remoteType,
            url: item.url ?? '',
            applyUrl: item.url,
            description: item.description ?? '',
            tags: [...(item.tags ?? []), 'Germany'],
            publishedAt: item.created_at
              ? new Date(item.created_at * 1000)
              : undefined,
          };
        });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

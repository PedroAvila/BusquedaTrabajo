import { AppConfig } from '../../config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface RemotiveResponse {
  jobs?: RemotiveJob[];
}

export class RemotiveProvider implements JobProvider {
  readonly name = 'Remotive';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    try {
      const data = await httpGet<RemotiveResponse>(
        'https://remotive.com/api/remote-jobs?category=software-dev&limit=100',
        timeoutMs,
      );

      const jobs: RawJobOffer[] = (data.jobs ?? []).map((item) => ({
        externalId: String(item.id),
        source: this.name,
        title: item.title,
        company: item.company_name,
        location: item.candidate_required_location || 'Remote',
        remoteType: 'remote',
        url: item.url,
        applyUrl: item.url,
        description: item.description ?? '',
        tags: item.tags ?? [],
        publishedAt: item.publication_date
          ? new Date(item.publication_date)
          : undefined,
        salary: item.salary || undefined,
      }));

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

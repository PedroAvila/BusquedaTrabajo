import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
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

@Injectable()
export class RemotiveProvider implements JobProvider {
  readonly name = 'Remotive';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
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

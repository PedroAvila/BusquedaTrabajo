import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  jobGeo?: string;
  jobIndustry?: string[];
  jobDescription?: string;
  jobExcerpt?: string;
  pubDate?: string;
  annualSalaryMin?: string;
  annualSalaryMax?: string;
  salaryCurrency?: string;
}

interface JobicyResponse {
  jobs?: JobicyJob[];
}

@Injectable()
export class JobicyProvider implements JobProvider {
  readonly name = 'Jobicy';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const data = await httpGet<JobicyResponse>(
        'https://jobicy.com/api/v2/remote-jobs?count=50&industry=dev',
        timeoutMs,
      );

      const jobs: RawJobOffer[] = (data.jobs ?? []).map((item) => {
        const salary =
          item.annualSalaryMin || item.annualSalaryMax
            ? `${item.salaryCurrency ?? 'USD'} ${item.annualSalaryMin ?? '?'} - ${item.annualSalaryMax ?? '?'}`
            : undefined;

        return {
          externalId: String(item.id),
          source: this.name,
          title: item.jobTitle,
          company: item.companyName,
          location: item.jobGeo || 'Remote',
          remoteType: 'remote',
          url: item.url,
          applyUrl: item.url,
          description: item.jobDescription || item.jobExcerpt || '',
          tags: item.jobIndustry ?? [],
          publishedAt: item.pubDate ? new Date(item.pubDate) : undefined,
          salary,
        };
      });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

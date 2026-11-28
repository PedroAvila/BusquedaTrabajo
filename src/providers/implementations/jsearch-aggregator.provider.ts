import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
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

/**
 * Optional RapidAPI JSearch aggregator covering LinkedIn, Indeed, Glassdoor and Computrabajo
 * without datacenter IP blocks when JSEARCH_API_KEY is configured.
 */
@Injectable()
export class JSearchAggregatorProvider implements JobProvider {
  readonly name = 'JSearch (LinkedIn/Indeed/GoogleJobs)';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return Boolean(this.configService.get<string>('JSEARCH_API_KEY'));
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const apiKey = this.configService.get<string>('JSEARCH_API_KEY');
    if (!apiKey) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'JSEARCH_API_KEY not configured.',
      };
    }

    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    const queries = [
      'Senior C# .NET Azure backend developer remote LATAM',
      'Senior .NET backend developer remote USA',
    ];

    try {
      const jobs: RawJobOffer[] = [];
      for (const query of queries) {
        const res = await httpGet<JSearchResponse>(
          'https://jsearch.p.rapidapi.com/search',
          timeoutMs,
          {
            params: {
              query,
              page: '1',
              num_pages: '1',
              date_posted: 'today',
              remote_jobs_only: 'true',
            },
            headers: {
              'x-rapidapi-key': apiKey,
              'x-rapidapi-host': 'jsearch.p.rapidapi.com',
            },
          },
        );

        for (const item of res.data ?? []) {
          const postingUrl = item.job_google_link || item.job_apply_link || '';
          if (!postingUrl) continue;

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
              [item.job_city, item.job_country].filter(Boolean).join(', ') ||
              'Remote',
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
      }

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

import { AppConfig } from '../../config';
import { JOBICY_GEOS } from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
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

/**
 * Jobicy is queried once per geo scope (LATAM and Europe) instead of once
 * globally. This surfaces Europe-based remote roles without flooding the
 * pipeline with unrelated regions.
 */
export class JobicyProvider implements JobProvider {
  readonly name = 'Jobicy';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, geo] of JOBICY_GEOS.entries()) {
        try {
          const data = await httpGet<JobicyResponse>(
            'https://jobicy.com/api/v2/remote-jobs',
            timeoutMs,
            {
              params: { count: 50, industry: 'dev', geo },
            },
          );

          for (const item of data.jobs ?? []) {
            const key = String(item.id);
            if (seen.has(key)) continue;
            seen.add(key);

            const salary =
              item.annualSalaryMin || item.annualSalaryMax
                ? `${item.salaryCurrency ?? 'USD'} ${item.annualSalaryMin ?? '?'} - ${item.annualSalaryMax ?? '?'}`
                : undefined;

            jobs.push({
              externalId: key,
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
            });
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < JOBICY_GEOS.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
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
            ? `${failedQueries}/${JOBICY_GEOS.length} geo queries failed.`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

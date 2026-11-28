import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface HimalayasJob {
  guid?: string;
  title?: string;
  excerpt?: string;
  description?: string;
  companyName?: string;
  companySlug?: string;
  locationRestrictions?: string[];
  categories?: string[];
  applicationLink?: string;
  pubDate?: number;
  minSalary?: number;
  maxSalary?: number;
  currency?: string;
}

interface HimalayasResponse {
  jobs?: HimalayasJob[];
}

@Injectable()
export class HimalayasProvider implements JobProvider {
  readonly name = 'Himalayas';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const data = await httpGet<HimalayasResponse>(
        'https://himalayas.app/jobs/api?limit=50',
        timeoutMs,
      );

      const jobs: RawJobOffer[] = (data.jobs ?? [])
        .filter((item) => Boolean(item.title && (item.guid || item.applicationLink)))
        .map((item) => {
          const location =
            item.locationRestrictions && item.locationRestrictions.length > 0
              ? item.locationRestrictions.join(', ')
              : 'Remote Worldwide';
          const postingUrl = item.guid || item.applicationLink || '';
          const salary =
            item.minSalary || item.maxSalary
              ? `${item.currency ?? 'USD'} ${item.minSalary ?? '?'} - ${item.maxSalary ?? '?'}`
              : undefined;

          return {
            externalId: postingUrl,
            source: this.name,
            title: item.title ?? '',
            company: item.companyName || 'Unknown',
            companyUrl: item.companySlug
              ? `https://himalayas.app/companies/${item.companySlug}`
              : undefined,
            location,
            remoteType: 'remote',
            url: postingUrl,
            applyUrl: item.applicationLink || postingUrl,
            description: item.description || item.excerpt || '',
            tags: item.categories ?? [],
            publishedAt: item.pubDate ? new Date(item.pubDate * 1000) : undefined,
            salary,
          };
        });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

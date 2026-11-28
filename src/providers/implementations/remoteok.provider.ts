import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

interface RemoteOkEntry {
  id?: string;
  slug?: string;
  company?: string;
  position?: string;
  tags?: string[];
  location?: string;
  description?: string;
  url?: string;
  apply_url?: string;
  date?: string;
  salary_min?: number;
  salary_max?: number;
}

@Injectable()
export class RemoteOkProvider implements JobProvider {
  readonly name = 'RemoteOK';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const data = await httpGet<RemoteOkEntry[]>(
        'https://remoteok.com/api',
        timeoutMs,
      );

      const entries = Array.isArray(data)
        ? data.filter((item) => Boolean(item.id && item.position && item.url))
        : [];

      const jobs: RawJobOffer[] = entries.slice(0, 100).map((item) => {
        const salary =
          item.salary_min || item.salary_max
            ? `$${item.salary_min ?? '?'} - $${item.salary_max ?? '?'}`
            : undefined;

        return {
          externalId: String(item.id),
          source: this.name,
          title: item.position ?? '',
          company: item.company || 'Unknown',
          location: item.location || 'Remote',
          remoteType: 'remote',
          url: item.url ?? '',
          applyUrl: item.apply_url || item.url,
          description: item.description ?? '',
          tags: item.tags ?? [],
          publishedAt: item.date ? new Date(item.date) : undefined,
          salary,
        };
      });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

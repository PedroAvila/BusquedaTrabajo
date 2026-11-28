import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet, inferRemoteType } from '../provider-http.helper';

interface GetOnBoardItem {
  id: string;
  attributes: {
    title: string;
    description?: string;
    functions?: string;
    remote?: boolean;
    remote_zone?: string;
    country?: string;
    published_at?: number;
    min_salary?: number;
    max_salary?: number;
    company?: {
      data?: {
        attributes?: {
          name?: string;
          web?: string;
        };
      };
    };
  };
  links?: {
    public_url?: string;
  };
}

interface GetOnBoardResponse {
  data?: GetOnBoardItem[];
}

@Injectable()
export class GetOnBoardProvider implements JobProvider {
  readonly name = 'GetOnBoard';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const data = await httpGet<GetOnBoardResponse>(
        'https://www.getonbrd.com/api/v0/categories/programming/jobs?per_page=50&expand=["company"]',
        timeoutMs,
      );

      const jobs: RawJobOffer[] = (data.data ?? []).map((item) => {
        const attrs = item.attributes;
        const companyName = attrs.company?.data?.attributes?.name || 'Unknown';
        const companyUrl = attrs.company?.data?.attributes?.web || undefined;
        const postingUrl =
          item.links?.public_url || `https://www.getonbrd.com/jobs/${item.id}`;
        const location = attrs.remote
          ? `Remote (${attrs.remote_zone || attrs.country || 'LATAM'})`
          : attrs.country || 'LATAM';
        const salary =
          attrs.min_salary || attrs.max_salary
            ? `USD ${attrs.min_salary ?? '?'} - ${attrs.max_salary ?? '?'}`
            : undefined;

        return {
          externalId: item.id,
          source: this.name,
          title: attrs.title,
          company: companyName,
          companyUrl,
          location,
          remoteType: attrs.remote
            ? 'remote'
            : inferRemoteType(location, 'unknown'),
          url: postingUrl,
          applyUrl: postingUrl,
          description: [attrs.description ?? '', attrs.functions ?? ''].join('\n'),
          tags: ['LATAM'],
          publishedAt: attrs.published_at
            ? new Date(attrs.published_at * 1000)
            : undefined,
          salary,
        };
      });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

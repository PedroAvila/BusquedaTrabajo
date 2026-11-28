import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as cheerio from 'cheerio';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

const WWR_FEEDS = [
  'https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss',
  'https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss',
];

@Injectable()
export class WeWorkRemotelyProvider implements JobProvider {
  readonly name = 'WeWorkRemotely';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const jobs: RawJobOffer[] = [];
      for (const feedUrl of WWR_FEEDS) {
        const xml = await httpGet<string>(feedUrl, timeoutMs, {
          responseType: 'text',
        });
        const $ = cheerio.load(xml, { xmlMode: true });
        $('item').each((_, el) => {
          const fullTitle = $(el).find('title').text().trim();
          const link = $(el).find('link').text().trim();
          const guid = $(el).find('guid').text().trim() || link;
          const description = $(el).find('description').text().trim();
          const region = $(el).find('region').text().trim() || 'Remote';
          const pubDate = $(el).find('pubDate').text().trim();

          const [companyPart, ...titleParts] = fullTitle.split(':');
          const hasSplit = titleParts.length > 0;
          const company = hasSplit ? companyPart.trim() : 'Unknown';
          const title = hasSplit ? titleParts.join(':').trim() : fullTitle;

          if (title && link) {
            jobs.push({
              externalId: guid,
              source: this.name,
              title,
              company,
              location: region,
              remoteType: 'remote',
              url: link,
              applyUrl: link,
              description,
              tags: [],
              publishedAt: pubDate ? new Date(pubDate) : undefined,
            });
          }
        });
      }

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

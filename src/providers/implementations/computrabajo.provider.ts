import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as cheerio from 'cheerio';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet, inferRemoteType } from '../provider-http.helper';

/**
 * Optional best-effort Computrabajo search.
 * Disabled by default because Cloudflare/anti-bot often blocks datacenter IPs.
 */
@Injectable()
export class ComputrabajoProvider implements JobProvider {
  readonly name = 'Computrabajo (Direct)';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return this.configService.get<boolean>('ENABLE_DIRECT_SCRAPERS', false);
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    if (!this.isEnabled()) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'Disabled (ENABLE_DIRECT_SCRAPERS=false).',
      };
    }

    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const html = await httpGet<string>(
        'https://pe.computrabajo.com/trabajo-de-net-en-remoto',
        timeoutMs,
        { responseType: 'text' },
      );

      if (html.includes('cf-browser-verification') || html.includes('Just a moment')) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: 'Computrabajo returned an anti-bot challenge.',
        };
      }

      const $ = cheerio.load(html);
      const jobs: RawJobOffer[] = [];
      $('article.box_offer').each((_, el) => {
        const titleEl = $(el).find('a.js-o-link').first();
        const title = titleEl.text().trim();
        const relUrl = titleEl.attr('href')?.trim() ?? '';
        const url = relUrl.startsWith('http')
          ? relUrl
          : `https://pe.computrabajo.com${relUrl}`;
        const company = $(el).find('a.fc_base').first().text().trim() || 'Confidencial';
        const location = $(el).find('p.fs16').text().trim() || 'Remoto';
        const id = $(el).attr('data-id') || url;

        if (title && relUrl) {
          jobs.push({
            externalId: id,
            source: this.name,
            title,
            company,
            location,
            remoteType: inferRemoteType(location, 'remote'),
            url,
            applyUrl: url,
            description: $(el).text().replace(/\s+/g, ' ').trim(),
            tags: ['Computrabajo', 'LATAM'],
          });
        }
      });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as cheerio from 'cheerio';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

/**
 * Optional best-effort LinkedIn public guest search.
 * Disabled by default (ENABLE_DIRECT_SCRAPERS=false) because datacenter IPs often receive HTTP 429/999.
 */
@Injectable()
export class LinkedInGuestProvider implements JobProvider {
  readonly name = 'LinkedIn (Direct)';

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
        message: 'Disabled (ENABLE_DIRECT_SCRAPERS=false). Use JSearch API for stable LinkedIn coverage.',
      };
    }

    const timeoutMs = this.configService.get<number>('REQUEST_TIMEOUT_MS', 15000);
    try {
      const html = await httpGet<string>(
        'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search',
        timeoutMs,
        {
          responseType: 'text',
          params: {
            keywords: 'C# .NET Azure Backend',
            f_WT: '2', // Remote
            f_TPR: 'r86400', // Last 24h
          },
        },
      );

      if (html.includes('authwall') || html.includes('captcha')) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: 'LinkedIn returned an authwall/anti-bot check.',
        };
      }

      const $ = cheerio.load(html);
      const jobs: RawJobOffer[] = [];
      $('li').each((_, el) => {
        const title = $(el).find('.base-search-card__title').text().trim();
        const company = $(el).find('.base-search-card__subtitle').text().trim();
        const location = $(el).find('.job-search-card__location').text().trim();
        const url = $(el).find('a.base-card__full-link').attr('href')?.trim() ?? '';
        const urn = $(el).find('.base-card').attr('data-entity-urn') ?? url;

        if (title && url) {
          jobs.push({
            externalId: urn,
            source: this.name,
            title,
            company: company || 'Unknown',
            location: location || 'Remote',
            remoteType: 'remote',
            url: url.split('?')[0],
            applyUrl: url.split('?')[0],
            description: `${title} at ${company} (${location})`,
            tags: ['LinkedIn'],
          });
        }
      });

      return { source: this.name, status: 'ok', jobs };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

import * as cheerio from 'cheerio';
import { AppConfig } from '../../config';
import { LINKEDIN_QUERIES } from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import { buildProviderFailure, httpGet } from '../provider-http.helper';

const QUERY_DELAY_MS = 1000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Optional best-effort LinkedIn public guest search.
 * Disabled by default (ENABLE_DIRECT_SCRAPERS=false) because datacenter IPs often receive HTTP 429/999.
 */
export class LinkedInGuestProvider implements JobProvider {
  readonly name = 'LinkedIn (Direct)';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return this.config.enableDirectScrapers;
  }

  private parseJobs(
    html: string,
    jobs: RawJobOffer[],
    seen: Set<string>,
  ): 'ok' | 'blocked' {
    if (html.includes('authwall') || html.includes('captcha')) {
      return 'blocked';
    }

    const $ = cheerio.load(html);
    $('li').each((_, el) => {
      const title = $(el).find('.base-search-card__title').text().trim();
      const company = $(el).find('.base-search-card__subtitle').text().trim();
      const location = $(el).find('.job-search-card__location').text().trim();
      const rawUrl =
        $(el).find('a.base-card__full-link').attr('href')?.trim() ?? '';
      const url = rawUrl.split('?')[0];
      const urn = $(el).find('.base-card').attr('data-entity-urn') ?? url;

      if (!title || !url) return;

      const key = urn || url;
      if (seen.has(key)) return;
      seen.add(key);

      jobs.push({
        externalId: urn || url,
        source: this.name,
        title,
        company: company || 'Unknown',
        location: location || 'Remote',
        remoteType: 'remote',
        url,
        applyUrl: url,
        description: `${title} at ${company} (${location})`,
        tags: ['LinkedIn'],
      });
    });

    return 'ok';
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    if (!this.isEnabled()) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message:
          'Disabled (ENABLE_DIRECT_SCRAPERS=false). Use JSearch API for stable LinkedIn coverage.',
      };
    }

    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let blockedQueries = 0;
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, query] of LINKEDIN_QUERIES.entries()) {
        try {
          const html = await httpGet<string>(
            'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search',
            timeoutMs,
            {
              responseType: 'text',
              params: {
                keywords: query,
                f_WT: '2', // Remote
                f_TPR: 'r86400', // Last 24h
              },
            },
          );

          if (this.parseJobs(html, jobs, seen) === 'blocked') {
            blockedQueries++;
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < LINKEDIN_QUERIES.length - 1) {
          await delay(QUERY_DELAY_MS);
        }
      }

      if (jobs.length === 0 && blockedQueries > 0) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: `LinkedIn returned an authwall/anti-bot check for ${blockedQueries}/${LINKEDIN_QUERIES.length} queries.`,
        };
      }

      if (jobs.length === 0 && lastError) {
        return buildProviderFailure(this.name, lastError);
      }

      const warnings: string[] = [];
      if (blockedQueries > 0) {
        warnings.push(
          `${blockedQueries}/${LINKEDIN_QUERIES.length} queries were blocked.`,
        );
      }
      if (failedQueries > 0) {
        warnings.push(
          `${failedQueries}/${LINKEDIN_QUERIES.length} queries failed.`,
        );
      }

      return {
        source: this.name,
        status: 'ok',
        jobs,
        message: warnings.length > 0 ? warnings.join(' ') : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

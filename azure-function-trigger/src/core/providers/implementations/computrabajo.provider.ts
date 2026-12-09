import * as cheerio from 'cheerio';
import { AppConfig } from '../../config';
import {
  buildComputrabajoUrl,
  COMPUTRABAJO_SEARCHES,
} from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
  RemoteType,
} from '../job-provider.interface';
import {
  buildProviderFailure,
  httpGet,
  inferRemoteType,
} from '../provider-http.helper';

const QUERY_DELAY_MS = 750;
const COMPUTRABAJO_BASE_URL = 'https://pe.computrabajo.com';
export const COMPUTRABAJO_SOURCE = 'Computrabajo (Direct)';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function isComputrabajoBlocked(html: string): boolean {
  return (
    html.includes('cf-browser-verification') || html.includes('Just a moment')
  );
}

export function detectComputrabajoRemoteType(
  modality: string,
  location: string,
): RemoteType {
  const text = `${modality} ${location}`.toLowerCase();

  if (
    /\b(remote|remoto)\b/.test(text) &&
    /\b(hybrid|híbrido|presencial)\b/.test(text)
  ) {
    return 'hybrid';
  }
  if (/\b(remote|remoto)\b/.test(text)) return 'remote';
  if (/\b(hybrid|híbrido)\b/.test(text)) return 'hybrid';
  if (/\b(on-?site|presencial)\b/.test(text)) return 'onsite';

  return inferRemoteType(location, 'unknown');
}

export function parseComputrabajoOffers(html: string): RawJobOffer[] {
  if (isComputrabajoBlocked(html)) return [];

  const $ = cheerio.load(html);
  const jobs: RawJobOffer[] = [];

  $('article.box_offer').each((_, el) => {
    const titleEl = $(el).find('a.js-o-link').first();
    const title = normalizeText(titleEl.text());
    const relUrl = titleEl.attr('href')?.trim() ?? '';
    const url = relUrl.startsWith('http')
      ? relUrl
      : `${COMPUTRABAJO_BASE_URL}${relUrl}`;
    const company =
      normalizeText(
        $(el).find('a[offer-grid-article-company-url]').first().text(),
      ) ||
      normalizeText($(el).find('p.dFlex a.fc_base').first().text()) ||
      'Confidencial';
    const location =
      normalizeText(
        $(el)
          .find('p.fs16.fc_base.mt5')
          .filter((__, paragraph) => $(paragraph).find('a').length === 0)
          .first()
          .text(),
      ) || 'Remoto';
    const modality = normalizeText($(el).find('div.fs13.mt15').first().text());
    const id = $(el).attr('data-id') || url;

    if (!title || !relUrl) return;

    jobs.push({
      externalId: id,
      source: COMPUTRABAJO_SOURCE,
      title,
      company,
      location,
      remoteType: detectComputrabajoRemoteType(modality, location),
      url,
      applyUrl: url,
      description: normalizeText($(el).text()),
      tags: ['Computrabajo', 'LATAM'],
    });
  });

  return jobs;
}

/**
 * Optional best-effort Computrabajo search.
 * Disabled by default because Cloudflare/anti-bot often blocks datacenter IPs.
 */
export class ComputrabajoProvider implements JobProvider {
  readonly name = COMPUTRABAJO_SOURCE;

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return this.config.enableDirectScrapers;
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

    const timeoutMs = this.config.requestTimeoutMs;
    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();
    let blockedQueries = 0;
    let failedQueries = 0;
    let lastError: unknown;

    try {
      for (const [index, search] of COMPUTRABAJO_SEARCHES.entries()) {
        try {
          const html = await httpGet<string>(
            buildComputrabajoUrl(search.slug, search.scope),
            timeoutMs,
            { responseType: 'text' },
          );

          if (isComputrabajoBlocked(html)) {
            blockedQueries++;
          } else {
            for (const job of parseComputrabajoOffers(html)) {
              const key = job.externalId || job.url;
              if (seen.has(key)) continue;
              seen.add(key);
              jobs.push(job);
            }
          }
        } catch (error) {
          failedQueries++;
          lastError = error;
        }

        if (index < COMPUTRABAJO_SEARCHES.length - 1) {
          await delay(QUERY_DELAY_MS);
        }
      }

      if (jobs.length === 0 && blockedQueries > 0) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: `Computrabajo returned an anti-bot challenge for ${blockedQueries}/${COMPUTRABAJO_SEARCHES.length} queries.`,
        };
      }

      if (jobs.length === 0 && lastError) {
        return buildProviderFailure(this.name, lastError);
      }

      const warnings: string[] = [];
      if (blockedQueries > 0) {
        warnings.push(
          `${blockedQueries}/${COMPUTRABAJO_SEARCHES.length} queries were blocked.`,
        );
      }
      if (failedQueries > 0) {
        warnings.push(
          `${failedQueries}/${COMPUTRABAJO_SEARCHES.length} queries failed.`,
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

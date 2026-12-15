import { AppConfig } from '../../config';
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

const SITEMAP_URL = 'https://www.bumeran.com.pe/sitemap_avisos_bum.xml';

/**
 * Bumeran serves a JavaScript-only shell to regular clients. Its public
 * pages are server-side rendered for crawler user agents, so the provider
 * requests the sitemap and detail pages as a crawler and parses the
 * JobPosting JSON-LD exposed in that version of the page.
 */
const BUMERAN_USER_AGENT =
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const SPA_SHELL_MARKER = 'You need to enable JavaScript';
const SITEMAP_TIMEOUT_FLOOR_MS = 30000;
const MAX_SITEMAP_AGE_DAYS = 2;
const MAX_DETAIL_FETCHES = 40;
const DETAIL_CONCURRENCY = 3;
const DETAIL_DELAY_MS = 200;

/**
 * Slugs are the only cheap signal available before downloading a detail
 * page. The pattern, mixed with the age filter, keeps the run small.
 */
const RELEVANT_SLUG_PATTERN = new RegExp(
  '(?:^|[-/])(?:net|dotnet|asp-net|net-core|csharp|c-sharp|azure|' +
    'backend|back-end|fullstack|full-stack|node|nodejs|node-js|nestjs|' +
    'nest-js|nest|typescript|devops|cloud|software|developer|desarrollador|' +
    'programador|analista|tech|lead)(?=[-/.]|$)',
  'i',
);

export interface BumeranSitemapEntry {
  url: string;
  lastmod?: string;
  externalId: string;
}

export interface BumeranJobPosting {
  '@type'?: string | string[];
  title?: string;
  description?: string;
  datePosted?: string;
  validThrough?: string;
  employmentType?: string | string[];
  hiringOrganization?: {
    name?: string;
    sameAs?: string;
  };
  jobLocation?: {
    address?: {
      addressLocality?: string;
      addressRegion?: string;
      addressCountry?: string | { name?: string };
    };
  };
  baseSalary?: {
    currency?: string;
    value?: number | string | { value?: number | string; unitText?: string };
  };
}

function firstXmlTag(block: string, tag: string): string | undefined {
  const match = new RegExp(`<${tag}>\\s*([^<]+?)\\s*</${tag}>`, 'i').exec(
    block,
  );
  return match ? match[1] : undefined;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function extractBumeranId(url: string): string | null {
  const match = /-(\d{6,})\.html(?:[?#]|$)/i.exec(url);
  return match ? match[1] : null;
}

export function parseBumeranSitemap(xml: string): BumeranSitemapEntry[] {
  const entries: BumeranSitemapEntry[] = [];
  const blocks = xml.match(/<url>[\s\S]*?<\/url>/gi) ?? [];

  for (const block of blocks) {
    const loc = firstXmlTag(block, 'loc');
    if (!loc) continue;

    const url = decodeXmlEntities(loc);
    const externalId = extractBumeranId(url);
    if (!externalId) continue;

    entries.push({
      url,
      lastmod: firstXmlTag(block, 'lastmod'),
      externalId,
    });
  }

  return entries;
}

export function isRelevantBumeranUrl(url: string): boolean {
  const slug = url.split('/').pop() ?? url;
  let decoded = slug;

  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // Keep the raw slug if it contains malformed escape sequences.
  }

  return RELEVANT_SLUG_PATTERN.test(decoded);
}

function findJobPosting(value: unknown): BumeranJobPosting | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findJobPosting(item);
      if (found) return found;
    }
    return null;
  }

  if (typeof value !== 'object' || value === null) return null;

  const record = value as Record<string, unknown>;
  const type = record['@type'];

  if (
    type === 'JobPosting' ||
    (Array.isArray(type) && type.includes('JobPosting'))
  ) {
    return record as unknown as BumeranJobPosting;
  }

  if (record['@graph'] !== undefined) {
    return findJobPosting(record['@graph']);
  }

  return null;
}

export function extractBumeranJobPosting(
  html: string,
): BumeranJobPosting | null {
  const scripts = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  for (const script of scripts) {
    const content = script[1]?.trim();
    if (!content) continue;

    try {
      const parsed: unknown = JSON.parse(content);
      const posting = findJobPosting(parsed);
      if (posting) return posting;
    } catch {
      // Ignore malformed JSON-LD blocks and keep looking.
    }
  }

  return null;
}

function addressCountryText(
  country: string | { name?: string } | undefined,
): string | undefined {
  if (!country) return undefined;
  return typeof country === 'string' ? country : country.name;
}

function formatBumeranSalary(
  salary: BumeranJobPosting['baseSalary'],
): string | undefined {
  if (!salary) return undefined;

  const value = salary.value;
  const amount =
    typeof value === 'number' || typeof value === 'string'
      ? value
      : value?.value;

  // Bumeran publishes an empty string when the employer hides the salary.
  const numericAmount =
    typeof amount === 'number'
      ? amount
      : typeof amount === 'string' && amount.trim() !== ''
        ? Number(amount)
        : Number.NaN;

  if (!Number.isFinite(numericAmount)) return undefined;

  const currency = salary.currency ?? '';
  const unit = typeof value === 'object' ? value?.unitText : undefined;
  const unitLabel = unit ? ` / ${unit.toLowerCase()}` : '';

  return `${currency} ${numericAmount}${unitLabel}`.trim();
}

function parseBumeranDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function detectBumeranRemoteType(
  title: string,
  location: string,
  description: string,
): RemoteType {
  const haystack = `${title} ${location} ${description}`.toLowerCase();

  if (
    /\b(remoto|remote|teletrabajo|home\s*office|desde\s*casa)\b/.test(haystack)
  ) {
    return 'remote';
  }
  if (/\b(h[ií]brido|hybrid)\b/.test(haystack)) {
    return 'hybrid';
  }
  if (/\b(presencial|on-?site)\b/.test(haystack)) {
    return 'onsite';
  }

  return inferRemoteType(location, 'unknown');
}

export function mapBumeranJobPosting(
  posting: BumeranJobPosting,
  url: string,
  source = 'Bumeran',
): RawJobOffer | null {
  const title = posting.title?.trim();
  const externalId = extractBumeranId(url);

  if (!title || !externalId) return null;

  const company = posting.hiringOrganization?.name?.trim() || 'Confidencial';
  const companyUrl = posting.hiringOrganization?.sameAs?.trim() || undefined;
  const address = posting.jobLocation?.address;
  const location =
    [
      address?.addressLocality,
      address?.addressRegion,
      addressCountryText(address?.addressCountry),
    ]
      .filter((part): part is string => Boolean(part))
      .join(', ') || 'Perú';
  const description = posting.description ?? '';

  return {
    externalId,
    source,
    title,
    company,
    companyUrl,
    location,
    remoteType: detectBumeranRemoteType(title, location, description),
    url,
    applyUrl: url,
    description,
    tags: ['Bumeran', 'LATAM', 'Perú'],
    publishedAt: parseBumeranDate(posting.datePosted),
    salary: formatBumeranSalary(posting.baseSalary),
  };
}

function isRecentPosting(lastmod: string | undefined, now: number): boolean {
  if (!lastmod) return true;

  const published = Date.parse(`${lastmod}T00:00:00Z`);
  if (Number.isNaN(published)) return true;

  return now - published <= MAX_SITEMAP_AGE_DAYS * 24 * 60 * 60 * 1000;
}

function compareNewestFirst(
  left: BumeranSitemapEntry,
  right: BumeranSitemapEntry,
): number {
  const leftTime = left.lastmod ? Date.parse(`${left.lastmod}T00:00:00Z`) : 0;
  const rightTime = right.lastmod
    ? Date.parse(`${right.lastmod}T00:00:00Z`)
    : 0;

  if (rightTime !== leftTime) return rightTime - leftTime;
  return Number(right.externalId) - Number(left.externalId);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BumeranProvider implements JobProvider {
  readonly name = 'Bumeran';

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return this.config.enableBumeran;
  }

  private async fetchDetails(
    entries: BumeranSitemapEntry[],
    timeoutMs: number,
  ): Promise<{ jobs: RawJobOffer[]; failures: number; shellCount: number }> {
    const jobs: RawJobOffer[] = [];
    let failures = 0;
    let shellCount = 0;

    for (
      let offset = 0;
      offset < entries.length;
      offset += DETAIL_CONCURRENCY
    ) {
      const batch = entries.slice(offset, offset + DETAIL_CONCURRENCY);

      const results = await Promise.allSettled(
        batch.map(async (entry) => {
          const html = await httpGet<string>(entry.url, timeoutMs, {
            responseType: 'text',
            headers: {
              'User-Agent': BUMERAN_USER_AGENT,
              Accept: 'text/html,application/xhtml+xml',
            },
          });

          const posting = extractBumeranJobPosting(html);

          if (!posting) {
            // Rendered pages also keep the React fallback text, so only
            // treat the marker as a block when there is no JSON-LD payload.
            return { job: null, shell: html.includes(SPA_SHELL_MARKER) };
          }

          return {
            job: mapBumeranJobPosting(posting, entry.url, this.name),
            shell: false,
          };
        }),
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          if (result.value.job) {
            jobs.push(result.value.job);
          } else {
            failures++;
            if (result.value.shell) shellCount++;
          }
        } else {
          failures++;
        }
      }

      if (offset + DETAIL_CONCURRENCY < entries.length) {
        await delay(DETAIL_DELAY_MS);
      }
    }

    return { jobs, failures, shellCount };
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    if (!this.isEnabled()) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'Disabled (ENABLE_BUMERAN=false).',
      };
    }

    const timeoutMs = this.config.requestTimeoutMs;

    try {
      const xml = await httpGet<string>(
        SITEMAP_URL,
        Math.max(timeoutMs, SITEMAP_TIMEOUT_FLOOR_MS),
        {
          responseType: 'text',
          headers: {
            'User-Agent': BUMERAN_USER_AGENT,
            Accept: 'application/xml,text/xml,text/html',
          },
        },
      );

      if (!xml.includes('<urlset')) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: 'Bumeran sitemap did not return XML (anti-bot challenge?).',
        };
      }

      const now = Date.now();
      const candidates = parseBumeranSitemap(xml)
        .filter((entry) => isRecentPosting(entry.lastmod, now))
        .filter((entry) => isRelevantBumeranUrl(entry.url))
        .sort(compareNewestFirst)
        .slice(0, MAX_DETAIL_FETCHES);

      if (candidates.length === 0) {
        return {
          source: this.name,
          status: 'ok',
          jobs: [],
          message: 'No recent Bumeran postings matched the keyword filter.',
        };
      }

      const { jobs, failures, shellCount } = await this.fetchDetails(
        candidates,
        timeoutMs,
      );

      if (jobs.length === 0 && shellCount > 0) {
        return {
          source: this.name,
          status: 'blocked',
          jobs: [],
          message: `Bumeran returned the JavaScript-only shell for ${shellCount} candidate page(s).`,
        };
      }

      return {
        source: this.name,
        status: 'ok',
        jobs,
        message:
          failures > 0
            ? `Parsed ${jobs.length}/${candidates.length} candidate pages (${failures} failed).`
            : undefined,
      };
    } catch (error) {
      return buildProviderFailure(this.name, error);
    }
  }
}

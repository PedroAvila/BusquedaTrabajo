import { AppConfig } from '../../config';
import {
  DEFAULT_GREENHOUSE_BOARDS,
  GREENHOUSE_LATAM_LOCATION_PATTERNS,
  GREENHOUSE_NON_LATAM_LOCATION_PATTERNS,
  GREENHOUSE_REMOTE_LOCATION_PATTERN,
  GREENHOUSE_SOURCE,
  GREENHOUSE_TITLE_PATTERNS,
} from '../../search-queries.config';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from '../job-provider.interface';
import {
  buildProviderFailure,
  httpGet,
  inferRemoteType,
} from '../provider-http.helper';

interface GreenhouseDepartment {
  name?: string;
}

interface GreenhouseJob {
  id?: number | string;
  title?: string;
  absolute_url?: string;
  location?: { name?: string };
  company_name?: string;
  updated_at?: string;
  first_published?: string;
  content?: string;
  departments?: GreenhouseDepartment[];
}

interface GreenhouseBoardResponse {
  jobs?: GreenhouseJob[];
}

const GREENHOUSE_API_BASE = 'https://boards-api.greenhouse.io/v1/boards';
const BOARD_CONCURRENCY = 4;
const DETAIL_CONCURRENCY = 6;
const MAX_DETAILS_PER_BOARD = 12;
const MAX_TOTAL_DETAILS = 80;

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

/**
 * Greenhouse returns the job `content` HTML-escaped (`&lt;p&gt;...`).
 * Decode it so JobNormalizerService can strip the tags correctly.
 */
export function decodeGreenhouseHtml(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const key = entity.toLowerCase();

    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }

    return HTML_ENTITIES[key] ?? match;
  });
}

/**
 * LATAM scope requested for this source: USA, Mexico, Central America, the
 * Caribbean and every South American country, plus remote roles with no
 * country restriction. Canada and EMEA/APAC are out of scope unless the offer
 * also mentions a target country.
 */
export function isGreenhouseLocationInScope(location: string): boolean {
  const text = location.trim();
  if (!text) return false;

  if (
    GREENHOUSE_LATAM_LOCATION_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    return true;
  }
  if (
    GREENHOUSE_NON_LATAM_LOCATION_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    return false;
  }

  return GREENHOUSE_REMOTE_LOCATION_PATTERN.test(text);
}

export function matchesGreenhouseTitle(title: string): boolean {
  return GREENHOUSE_TITLE_PATTERNS.some((pattern) => pattern.test(title));
}

async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const item = items[index];
        index += 1;
        await worker(item);
      }
    },
  );

  await Promise.all(runners);
}

function prettifyBoardName(token: string): string {
  return token
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function parseDate(value?: string): Date | undefined {
  if (!value) return undefined;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export class GreenhouseProvider implements JobProvider {
  readonly name = GREENHOUSE_SOURCE;

  constructor(private readonly config: AppConfig) {}

  isEnabled(): boolean {
    return this.config.enableGreenhouse !== false;
  }

  private mapJob(
    boardToken: string,
    summary: GreenhouseJob,
    detail: GreenhouseJob,
  ): RawJobOffer {
    const externalId = String(detail.id ?? summary.id);
    const title = detail.title ?? summary.title ?? '';
    const location = detail.location?.name ?? summary.location?.name ?? '';
    const postingUrl =
      detail.absolute_url ??
      summary.absolute_url ??
      `https://job-boards.greenhouse.io/${boardToken}/jobs/${externalId}`;
    const company =
      detail.company_name ??
      summary.company_name ??
      prettifyBoardName(boardToken);
    const departments = (detail.departments ?? [])
      .map((department) => department.name)
      .filter((name): name is string => Boolean(name));
    const description = decodeGreenhouseHtml(
      detail.content ?? summary.content ?? '',
    );
    const publishedAt = parseDate(
      detail.first_published ??
        summary.first_published ??
        detail.updated_at ??
        summary.updated_at,
    );

    return {
      externalId: `${boardToken}:${externalId}`,
      source: this.name,
      title,
      company,
      location,
      remoteType: inferRemoteType(location, 'unknown'),
      url: postingUrl,
      applyUrl: postingUrl,
      description,
      tags: ['Greenhouse', 'LATAM', ...departments],
      publishedAt,
      sourceScope: 'greenhouse-latam',
    };
  }

  async fetchJobs(): Promise<ProviderFetchResult> {
    if (!this.isEnabled()) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'Disabled (ENABLE_GREENHOUSE=false).',
      };
    }

    const timeoutMs = this.config.requestTimeoutMs;
    const boards =
      this.config.greenhouseBoards && this.config.greenhouseBoards.length > 0
        ? this.config.greenhouseBoards
        : [...DEFAULT_GREENHOUSE_BOARDS];

    if (boards.length === 0) {
      return {
        source: this.name,
        status: 'skipped',
        jobs: [],
        message: 'No Greenhouse boards configured (GREENHOUSE_BOARDS).',
      };
    }

    const matchesByBoard = new Map<string, GreenhouseJob[]>();
    let failedBoards = 0;
    let lastError: unknown;

    await mapWithConcurrency(boards, BOARD_CONCURRENCY, async (token) => {
      try {
        const data = await httpGet<GreenhouseBoardResponse>(
          `${GREENHOUSE_API_BASE}/${token}/jobs`,
          timeoutMs,
          { params: { content: 'false' } },
        );

        for (const job of data.jobs ?? []) {
          if (!job.id || !job.title) continue;

          const location = job.location?.name ?? '';
          if (!matchesGreenhouseTitle(job.title)) continue;
          if (!isGreenhouseLocationInScope(location)) continue;

          const boardMatches = matchesByBoard.get(token) ?? [];
          boardMatches.push(job);
          matchesByBoard.set(token, boardMatches);
        }
      } catch (error) {
        failedBoards += 1;
        lastError = error;
      }
    });

    const selected: Array<{ token: string; job: GreenhouseJob }> = [];

    for (const [token, boardMatches] of matchesByBoard) {
      const newestFirst = [...boardMatches].sort(
        (a, b) =>
          (parseDate(b.updated_at)?.getTime() ?? 0) -
          (parseDate(a.updated_at)?.getTime() ?? 0),
      );

      for (const job of newestFirst.slice(0, MAX_DETAILS_PER_BOARD)) {
        if (selected.length >= MAX_TOTAL_DETAILS) break;
        selected.push({ token, job });
      }
    }

    const jobs: RawJobOffer[] = [];
    const seen = new Set<string>();

    await mapWithConcurrency(selected, DETAIL_CONCURRENCY, async (entry) => {
      const { token, job } = entry;
      let detail = job;

      try {
        detail = await httpGet<GreenhouseJob>(
          `${GREENHOUSE_API_BASE}/${token}/jobs/${job.id}`,
          timeoutMs,
          { params: { content: 'true' } },
        );
      } catch {
        // The summary is still useful when the detail request fails; the
        // normalizer and matcher decide whether it has enough signal.
      }

      const mapped = this.mapJob(token, job, detail);
      if (seen.has(mapped.externalId)) return;

      seen.add(mapped.externalId);
      jobs.push(mapped);
    });

    if (jobs.length === 0 && lastError) {
      return buildProviderFailure(this.name, lastError);
    }

    jobs.sort(
      (a, b) =>
        (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
    );

    return {
      source: this.name,
      status: 'ok',
      jobs,
      message:
        failedBoards > 0
          ? `${failedBoards}/${boards.length} Greenhouse boards failed.`
          : undefined,
    };
  }
}

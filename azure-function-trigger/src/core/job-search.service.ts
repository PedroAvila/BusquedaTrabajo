import { AppConfig } from './config';
import { createLogger, Logger } from './logger';
import { ContactExtractorService } from './matching/contact-extractor.service';
import {
  JobNormalizerService,
  NormalizedJob,
} from './matching/job-normalizer.service';
import {
  ProfileMatcherService,
  ScoredJob,
} from './matching/profile-matcher.service';
import { EmailService } from './notifications/email.service';
import {
  EmailJobEntry,
  EmailTemplateBuilder,
} from './notifications/email-template.builder';
import {
  JobProvider,
  ProviderFetchResult,
  RawJobOffer,
} from './providers/job-provider.interface';
import { SeenJobsRepository } from './storage/seen-jobs.repository';
import { GREENHOUSE_SOURCE } from './search-queries.config';

export interface RunResult {
  ranAt: Date;
  totalFetched: number;
  totalMatched: number;
  newJobs: number;
  emailSent: boolean;
  providerResults: ProviderFetchResult[];
}

export interface ProviderRunSummary {
  source: string;
  status: ProviderFetchResult['status'];
  count: number;
  message?: string;
}

export interface RunSummary {
  ranAt: string;
  totalFetched: number;
  totalMatched: number;
  newJobs: number;
  emailSent: boolean;
  providers: ProviderRunSummary[];
}

export function summarizeRun(result: RunResult): RunSummary {
  return {
    ranAt: result.ranAt.toISOString(),
    totalFetched: result.totalFetched,
    totalMatched: result.totalMatched,
    newJobs: result.newJobs,
    emailSent: result.emailSent,
    providers: result.providerResults.map((provider) => ({
      source: provider.source,
      status: provider.status,
      count: provider.jobs.length,
      message: provider.message,
    })),
  };
}

export class JobSearchService {
  private readonly logger: Logger = createLogger(JobSearchService.name);

  constructor(
    private readonly providers: JobProvider[],
    private readonly normalizer: JobNormalizerService,
    private readonly matcher: ProfileMatcherService,
    private readonly contactExtractor: ContactExtractorService,
    private readonly seenRepo: SeenJobsRepository,
    private readonly emailBuilder: EmailTemplateBuilder,
    private readonly emailService: EmailService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Existing portals are fetched first, so they win. A Greenhouse offer is
   * discarded when another source already returned the same canonical URL or
   * the same title + company, so the new source does not repeat coverage.
   */
  private dropDuplicatedGreenhouseJobs(jobs: NormalizedJob[]): NormalizedJob[] {
    const titleKey = (job: NormalizedJob): string =>
      `${job.raw.title}::${job.raw.company}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const existingUrls = new Set<string>();
    const existingTitles = new Set<string>();

    for (const job of jobs) {
      if (job.raw.source === GREENHOUSE_SOURCE) continue;

      existingUrls.add(job.raw.url);
      existingTitles.add(titleKey(job));
    }

    return jobs.filter(
      (job) =>
        job.raw.source !== GREENHOUSE_SOURCE ||
        (!existingUrls.has(job.raw.url) && !existingTitles.has(titleKey(job))),
    );
  }

  async run(): Promise<RunResult> {
    const ranAt = new Date();
    this.logger.log('=== Job Search Run Started ===');

    // 1. Fetch from all enabled providers in parallel, tolerating failures.
    const enabledProviders = this.providers.filter((provider) =>
      provider.isEnabled(),
    );
    const settled = await Promise.allSettled(
      enabledProviders.map((provider) => provider.fetchJobs()),
    );

    const providerResults: ProviderFetchResult[] = settled.map(
      (outcome, index) => {
        if (outcome.status === 'fulfilled') return outcome.value;

        const provider = enabledProviders[index];
        const reason = outcome.reason;
        return {
          source: provider.name,
          status: 'error',
          jobs: [],
          message: reason instanceof Error ? reason.message : String(reason),
        };
      },
    );

    // Include disabled providers in the status table of the email.
    const skippedResults: ProviderFetchResult[] = this.providers
      .filter((provider) => !provider.isEnabled())
      .map((provider) => ({
        source: provider.name,
        status: 'skipped',
        jobs: [],
        message: 'Provider disabled.',
      }));

    const allProviderResults = [...providerResults, ...skippedResults];
    const allJobs: RawJobOffer[] = providerResults.flatMap(
      (result) => result.jobs,
    );
    this.logger.log(
      `Fetched ${allJobs.length} raw jobs from ${providerResults.length} providers.`,
    );

    // 2. Normalize and deduplicate across portals. Greenhouse jobs that are
    // already covered by another source are dropped so they are not repeated.
    const normalized = this.dropDuplicatedGreenhouseJobs(
      this.normalizer.normalize(allJobs),
    );
    this.logger.log(`After normalization: ${normalized.length} unique jobs.`);

    // 3. Match against the candidate profile.
    const scored: ScoredJob[] = this.matcher.filter(normalized);
    this.logger.log(
      `After profile matching: ${scored.length} jobs pass the threshold.`,
    );

    // 4. Filter already-seen jobs.
    const fingerprints = scored.map((job) => job.normalized.fingerprint);
    const unseenFingerprints = new Set(
      await this.seenRepo.filterUnseen(fingerprints),
    );
    const newJobs = scored.filter((job) =>
      unseenFingerprints.has(job.normalized.fingerprint),
    );

    const jobsToSend = newJobs.slice(0, this.config.maxJobsInEmail);
    this.logger.log(
      `New unseen jobs to include in email: ${jobsToSend.length}`,
    );

    // 5. Build email entries with contact information.
    const emailEntries: EmailJobEntry[] = jobsToSend.map((job) => ({
      scored: job,
      contact: this.contactExtractor.extract(
        job.normalized.cleanDescription,
        job.normalized.raw.url,
        job.normalized.raw.applyUrl,
        job.normalized.raw.company,
        job.normalized.raw.companyUrl,
        job.normalized.raw.recruiterName,
        job.normalized.raw.contactEmail,
      ),
    }));

    // 6. Send email (or skip if empty and SEND_EMAIL_WHEN_EMPTY=false).
    let emailSent = false;

    if (jobsToSend.length > 0 || this.config.sendEmailWhenEmpty) {
      const dateStr = ranAt.toLocaleDateString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'America/Lima',
      });
      const subject =
        jobsToSend.length > 0
          ? `🔍 ${jobsToSend.length} nueva${
              jobsToSend.length > 1 ? 's vacantes' : ' vacante'
            } para ti — ${dateStr}`
          : `📋 Sin nuevas vacantes hoy — ${dateStr}`;

      const html = this.emailBuilder.build(
        emailEntries,
        allProviderResults,
        ranAt,
      );
      await this.emailService.send(subject, html);
      emailSent = true;

      // 7. Mark as seen ONLY after a successful email send.
      await this.seenRepo.markAsSeen(
        jobsToSend.map((job) => ({
          fingerprint: job.normalized.fingerprint,
          title: job.normalized.raw.title,
          company: job.normalized.raw.company,
          source: job.normalized.raw.source,
          url: job.normalized.raw.url,
        })),
      );
    } else {
      this.logger.log(
        'No new jobs and SEND_EMAIL_WHEN_EMPTY=false — skipping email.',
      );
    }

    this.logger.log('=== Job Search Run Completed ===');

    return {
      ranAt,
      totalFetched: allJobs.length,
      totalMatched: scored.length,
      newJobs: jobsToSend.length,
      emailSent,
      providerResults: allProviderResults,
    };
  }
}

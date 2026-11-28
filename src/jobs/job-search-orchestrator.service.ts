import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobProvider, ProviderFetchResult, RawJobOffer } from '../providers/job-provider.interface';
import { JOB_PROVIDERS } from '../providers/job-provider.interface';
import { JobNormalizerService } from '../matching/job-normalizer.service';
import { ProfileMatcherService, ScoredJob } from '../matching/profile-matcher.service';
import { ContactExtractorService } from '../matching/contact-extractor.service';
import { SeenJobsRepository, SEEN_JOBS_REPOSITORY } from '../storage/seen-jobs.repository';
import { EmailTemplateBuilder, EmailJobEntry } from '../notifications/email-template.builder';
import { EmailService } from '../notifications/email.service';

export interface RunResult {
  ranAt: Date;
  totalFetched: number;
  totalMatched: number;
  newJobs: number;
  emailSent: boolean;
  providerResults: ProviderFetchResult[];
}

@Injectable()
export class JobSearchOrchestrator {
  private readonly logger = new Logger(JobSearchOrchestrator.name);

  constructor(
    @Inject(JOB_PROVIDERS) private readonly providers: JobProvider[],
    private readonly normalizer: JobNormalizerService,
    private readonly matcher: ProfileMatcherService,
    private readonly contactExtractor: ContactExtractorService,
    @Inject(SEEN_JOBS_REPOSITORY) private readonly seenRepo: SeenJobsRepository,
    private readonly emailBuilder: EmailTemplateBuilder,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  async run(): Promise<RunResult> {
    const ranAt = new Date();
    this.logger.log('=== Job Search Run Started ===');

    // 1. Fetch from all providers in parallel, tolerating failures
    const providerResults = await Promise.all(
      this.providers
        .filter((p) => p.isEnabled())
        .map((p) =>
          p.fetchJobs().catch((err) => ({
            source: p.name,
            status: 'error' as const,
            jobs: [] as RawJobOffer[],
            message: String(err),
          })),
        ),
    );

    // Also add skipped providers for status table
    const skippedResults: ProviderFetchResult[] = this.providers
      .filter((p) => !p.isEnabled())
      .map((p) => ({ source: p.name, status: 'skipped' as const, jobs: [], message: 'Provider disabled.' }));

    const allProviderResults = [...providerResults, ...skippedResults];

    const allJobs: RawJobOffer[] = providerResults.flatMap((r) => r.jobs);
    this.logger.log(`Fetched ${allJobs.length} raw jobs from ${providerResults.length} providers.`);

    // 2. Normalize and deduplicate across portals
    const normalized = this.normalizer.normalize(allJobs);
    this.logger.log(`After normalization: ${normalized.length} unique jobs.`);

    // 3. Match against profile
    const scored: ScoredJob[] = this.matcher.filter(normalized);
    this.logger.log(`After profile matching: ${scored.length} jobs pass the threshold.`);

    // 4. Filter already-seen jobs
    const fingerprints = scored.map((s) => s.normalized.fingerprint);
    const unseenFingerprints = new Set(await this.seenRepo.filterUnseen(fingerprints));
    const newJobs = scored.filter((s) => unseenFingerprints.has(s.normalized.fingerprint));

    const maxJobs = this.configService.get<number>('MAX_JOBS_IN_EMAIL', 25);
    const jobsToSend = newJobs.slice(0, maxJobs);
    this.logger.log(`New unseen jobs to include in email: ${jobsToSend.length}`);

    // 5. Build email entries with contact info
    const emailEntries: EmailJobEntry[] = jobsToSend.map((s) => ({
      scored: s,
      contact: this.contactExtractor.extract(
        s.normalized.cleanDescription,
        s.normalized.raw.url,
        s.normalized.raw.applyUrl,
        s.normalized.raw.company,
        s.normalized.raw.companyUrl,
        s.normalized.raw.recruiterName,
        s.normalized.raw.contactEmail,
      ),
    }));

    // 6. Send email (or skip if empty and SEND_EMAIL_WHEN_EMPTY=false)
    const sendWhenEmpty = this.configService.get<boolean>('SEND_EMAIL_WHEN_EMPTY', false);
    let emailSent = false;

    if (jobsToSend.length > 0 || sendWhenEmpty) {
      const dateStr = ranAt.toLocaleDateString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'America/Lima',
      });
      const subject =
        jobsToSend.length > 0
          ? `🔍 ${jobsToSend.length} nueva${jobsToSend.length > 1 ? 's vacantes' : ' vacante'} para ti — ${dateStr}`
          : `📋 Sin nuevas vacantes hoy — ${dateStr}`;

      const html = this.emailBuilder.build(emailEntries, allProviderResults, ranAt);
      await this.emailService.send(subject, html);
      emailSent = true;

      // 7. Mark as seen ONLY after successful email send
      await this.seenRepo.markAsSeen(
        jobsToSend.map((s) => ({
          fingerprint: s.normalized.fingerprint,
          title: s.normalized.raw.title,
          company: s.normalized.raw.company,
          source: s.normalized.raw.source,
          url: s.normalized.raw.url,
        })),
      );
    } else {
      this.logger.log('No new jobs and SEND_EMAIL_WHEN_EMPTY=false — skipping email.');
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

import { AppConfig } from '../src/core/config';
import { JobSearchService } from '../src/core/job-search.service';
import { ContactExtractorService } from '../src/core/matching/contact-extractor.service';
import { JobNormalizerService } from '../src/core/matching/job-normalizer.service';
import { ProfileMatcherService } from '../src/core/matching/profile-matcher.service';
import { EmailService } from '../src/core/notifications/email.service';
import { EmailTemplateBuilder } from '../src/core/notifications/email-template.builder';
import {
  JobProvider,
  RawJobOffer,
} from '../src/core/providers/job-provider.interface';
import { SeenJobsRepository } from '../src/core/storage/seen-jobs.repository';
import { GREENHOUSE_SOURCE } from '../src/core/search-queries.config';

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    minMatchScore: 45,
    maxJobsInEmail: 25,
    sendEmailWhenEmpty: false,
    requestTimeoutMs: 15000,
    enableDirectScrapers: false,
    enableBumeran: true,
    enableGreenhouse: true,
    greenhouseBoards: ['gitlab'],
    allowUnverifiedForeignRemote: false,
    jsearchApiKey: '',
    adzunaAppId: '',
    adzunaAppKey: '',
    azureStorageConnectionString: '',
    azureTableName: 'SeenJobOffers',
    localSeenJobsPath: 'data/seen-jobs.json',
    dryRun: true,
    dryRunOutputPath: 'tmp/last-email-preview.html',
    smtp: {
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: '',
      pass: '',
      from: '',
      to: '',
    },
    ...overrides,
  };
}

function makeRaw(overrides: Partial<RawJobOffer> = {}): RawJobOffer {
  return {
    externalId: overrides.externalId ?? `id-${Math.random()}`,
    source: overrides.source ?? 'Test',
    title: overrides.title ?? 'Senior C# .NET Azure Developer',
    company: overrides.company ?? 'Acme',
    location: overrides.location ?? 'Remote LATAM',
    remoteType: overrides.remoteType ?? 'remote',
    url: overrides.url ?? `https://example.com/job/${Math.random()}`,
    description:
      overrides.description ??
      'Senior C# developer with .NET Core, Azure Functions, SQL Server and Microservices. Remote LATAM.',
    tags: overrides.tags ?? [],
    ...overrides,
  };
}

function makeProvider(name: string, jobs: RawJobOffer[]): JobProvider {
  return {
    name,
    isEnabled: () => true,
    fetchJobs: async () => ({ source: name, status: 'ok', jobs }),
  };
}

class FakeSeenRepo implements SeenJobsRepository {
  readonly seen = new Set<string>();
  readonly marked: string[] = [];
  allSeen = false;

  async filterUnseen(fingerprints: string[]): Promise<string[]> {
    if (this.allSeen) return [];
    return fingerprints.filter((fp) => !this.seen.has(fp));
  }

  async markAsSeen(
    entries: Array<{
      fingerprint: string;
      title: string;
      company: string;
      source: string;
      url: string;
    }>,
  ): Promise<void> {
    for (const entry of entries) {
      this.seen.add(entry.fingerprint);
      this.marked.push(entry.fingerprint);
    }
  }
}

function makeService(
  providers: JobProvider[],
  config: AppConfig,
  seenRepo = new FakeSeenRepo(),
) {
  const send = jest.fn(async () => undefined);
  const emailService = { send } as unknown as EmailService;

  const service = new JobSearchService(
    providers,
    new JobNormalizerService(),
    new ProfileMatcherService(config),
    new ContactExtractorService(),
    seenRepo,
    new EmailTemplateBuilder(),
    emailService,
    config,
  );

  return { service, seenRepo, send };
}

describe('JobSearchService', () => {
  it('continues when one provider fails', async () => {
    const failingProvider: JobProvider = {
      name: 'Broken',
      isEnabled: () => true,
      fetchJobs: async () => {
        throw new Error('boom');
      },
    };

    const { service } = makeService(
      [makeProvider('Good', [makeRaw()]), failingProvider],
      makeConfig(),
    );

    const result = await service.run();

    expect(result.totalFetched).toBe(1);
    expect(
      result.providerResults.find((provider) => provider.source === 'Broken')
        ?.status,
    ).toBe('error');
  });

  it('sends the email and marks jobs as seen after success', async () => {
    const { service, seenRepo, send } = makeService(
      [makeProvider('Good', [makeRaw()])],
      makeConfig(),
    );

    const result = await service.run();

    expect(result.emailSent).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(seenRepo.marked).toHaveLength(1);
  });

  it('skips the email when there are no new jobs', async () => {
    const seenRepo = new FakeSeenRepo();
    seenRepo.allSeen = true;

    const { service, send } = makeService(
      [makeProvider('Good', [makeRaw()])],
      makeConfig(),
      seenRepo,
    );

    const result = await service.run();

    expect(result.emailSent).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(seenRepo.marked).toHaveLength(0);
  });

  it('does not mark jobs as seen when the email fails', async () => {
    const { service, seenRepo, send } = makeService(
      [makeProvider('Good', [makeRaw()])],
      makeConfig(),
    );
    send.mockRejectedValueOnce(new Error('SMTP down'));

    await expect(service.run()).rejects.toThrow('SMTP down');
    expect(seenRepo.marked).toHaveLength(0);
  });

  it('caps the number of jobs included in the email', async () => {
    const jobs = [
      makeRaw({ externalId: 'a', url: 'https://example.com/a' }),
      makeRaw({ externalId: 'b', url: 'https://example.com/b' }),
      makeRaw({ externalId: 'c', url: 'https://example.com/c' }),
    ];

    const { service, seenRepo, send } = makeService(
      [makeProvider('Good', jobs)],
      makeConfig({ maxJobsInEmail: 2 }),
    );

    const result = await service.run();

    expect(result.newJobs).toBe(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(seenRepo.marked).toHaveLength(2);
  });

  it('does not repeat Greenhouse jobs already returned by another source', async () => {
    const existing = makeRaw({
      externalId: 'existing',
      source: 'Remotive',
      url: 'https://example.com/same',
      title: 'Senior .NET Developer',
      company: 'Acme',
    });
    const duplicate = makeRaw({
      externalId: 'gh-dup',
      source: GREENHOUSE_SOURCE,
      url: 'https://example.com/same?utm_source=greenhouse',
      title: 'Senior .NET Developer',
      company: 'Acme',
    });
    const newGreenhouseJob = makeRaw({
      externalId: 'gh-new',
      source: GREENHOUSE_SOURCE,
      url: 'https://example.com/gh-new',
      title: 'Backend Engineer (C#)',
      company: 'Globex',
      location: 'Remote - USA',
      sourceScope: 'greenhouse-latam',
    });

    const { service, seenRepo } = makeService(
      [
        makeProvider('Remotive', [existing]),
        makeProvider(GREENHOUSE_SOURCE, [duplicate, newGreenhouseJob]),
      ],
      makeConfig(),
    );

    const result = await service.run();

    expect(result.totalFetched).toBe(3);
    expect(result.newJobs).toBe(2);
    expect(seenRepo.marked).toHaveLength(2);
  });

  it('includes disabled providers as skipped in the status summary', async () => {
    const disabledProvider: JobProvider = {
      name: 'Disabled',
      isEnabled: () => false,
      fetchJobs: async () => ({
        source: 'Disabled',
        status: 'ok',
        jobs: [],
      }),
    };

    const { service } = makeService(
      [makeProvider('Good', [makeRaw()]), disabledProvider],
      makeConfig(),
    );

    const result = await service.run();

    expect(
      result.providerResults.find((provider) => provider.source === 'Disabled')
        ?.status,
    ).toBe('skipped');
  });
});

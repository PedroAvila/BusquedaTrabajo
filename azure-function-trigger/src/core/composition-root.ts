import { AppConfig } from './config';
import { JobSearchService } from './job-search.service';
import { ContactExtractorService } from './matching/contact-extractor.service';
import { JobNormalizerService } from './matching/job-normalizer.service';
import { ProfileMatcherService } from './matching/profile-matcher.service';
import { EmailService } from './notifications/email.service';
import { EmailTemplateBuilder } from './notifications/email-template.builder';
import { JobProvider } from './providers/job-provider.interface';
import { AdzunaProvider } from './providers/implementations/adzuna.provider';
import { ArbeitnowProvider } from './providers/implementations/arbeitnow.provider';
import { BumeranProvider } from './providers/implementations/bumeran.provider';
import { ComputrabajoProvider } from './providers/implementations/computrabajo.provider';
import { GetOnBoardProvider } from './providers/implementations/getonboard.provider';
import { GreenhouseProvider } from './providers/implementations/greenhouse.provider';
import { HimalayasProvider } from './providers/implementations/himalayas.provider';
import { JobicyProvider } from './providers/implementations/jobicy.provider';
import { JobTechSwedenProvider } from './providers/implementations/jobtech-sweden.provider';
import { JSearchAggregatorProvider } from './providers/implementations/jsearch-aggregator.provider';
import { LandingJobsProvider } from './providers/implementations/landing-jobs.provider';
import { LinkedInGuestProvider } from './providers/implementations/linkedin-guest.provider';
import { NavNorwayProvider } from './providers/implementations/nav-norway.provider';
import { RemoteOkProvider } from './providers/implementations/remoteok.provider';
import { RemotiveProvider } from './providers/implementations/remotive.provider';
import { WeWorkRemotelyProvider } from './providers/implementations/weworkremotely.provider';
import { WorkingNomadsProvider } from './providers/implementations/working-nomads.provider';
import { AzureTableSeenJobsRepository } from './storage/azure-table-seen-jobs.repository';
import { FileSeenJobsRepository } from './storage/file-seen-jobs.repository';
import { SeenJobsRepository } from './storage/seen-jobs.repository';

/**
 * Manual dependency wiring. This replaces NestJS DI with a single explicit
 * composition root, keeping the services framework-agnostic.
 */
export async function createJobSearchRunner(
  config: AppConfig,
): Promise<JobSearchService> {
  const providers: JobProvider[] = [
    new RemotiveProvider(config),
    new RemoteOkProvider(config),
    new HimalayasProvider(config),
    new JobicyProvider(config),
    new WeWorkRemotelyProvider(config),
    new WorkingNomadsProvider(config),
    new GetOnBoardProvider(config),
    new BumeranProvider(config),
    new ArbeitnowProvider(config),
    new JobTechSwedenProvider(config),
    new NavNorwayProvider(config),
    new LandingJobsProvider(config),
    new AdzunaProvider(config),
    new JSearchAggregatorProvider(config),
    new LinkedInGuestProvider(config),
    new ComputrabajoProvider(config),
    new GreenhouseProvider(config),
  ];

  let seenRepo: SeenJobsRepository;

  if (config.azureStorageConnectionString) {
    const azureRepo = new AzureTableSeenJobsRepository(
      config.azureStorageConnectionString,
      config.azureTableName,
    );
    await azureRepo.init();
    seenRepo = azureRepo;
  } else {
    seenRepo = new FileSeenJobsRepository(config.localSeenJobsPath);
  }

  return new JobSearchService(
    providers,
    new JobNormalizerService(),
    new ProfileMatcherService(config),
    new ContactExtractorService(),
    seenRepo,
    new EmailTemplateBuilder(),
    new EmailService(config),
    config,
  );
}

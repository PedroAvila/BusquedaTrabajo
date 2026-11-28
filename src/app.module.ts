import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { envValidationSchema } from './config/env.validation';

// Providers
import { JOB_PROVIDERS } from './providers/job-provider.interface';
import { RemotiveProvider } from './providers/implementations/remotive.provider';
import { RemoteOkProvider } from './providers/implementations/remoteok.provider';
import { HimalayasProvider } from './providers/implementations/himalayas.provider';
import { JobicyProvider } from './providers/implementations/jobicy.provider';
import { WeWorkRemotelyProvider } from './providers/implementations/weworkremotely.provider';
import { GetOnBoardProvider } from './providers/implementations/getonboard.provider';
import { JSearchAggregatorProvider } from './providers/implementations/jsearch-aggregator.provider';
import { LinkedInGuestProvider } from './providers/implementations/linkedin-guest.provider';
import { ComputrabajoProvider } from './providers/implementations/computrabajo.provider';

// Matching
import { JobNormalizerService } from './matching/job-normalizer.service';
import { ProfileMatcherService } from './matching/profile-matcher.service';
import { ContactExtractorService } from './matching/contact-extractor.service';

// Storage
import { SEEN_JOBS_REPOSITORY } from './storage/seen-jobs.repository';
import { AzureTableSeenJobsRepository } from './storage/azure-table-seen-jobs.repository';
import { FileSeenJobsRepository } from './storage/file-seen-jobs.repository';

// Notifications
import { EmailTemplateBuilder } from './notifications/email-template.builder';
import { EmailService } from './notifications/email.service';

// Jobs
import { JobSearchOrchestrator } from './jobs/job-search-orchestrator.service';
import { DailySearchCron } from './jobs/daily-search.cron';
import { JobsController } from './jobs/jobs.controller';

// Health
import { HealthController } from './health/health.controller';

const ALL_PROVIDER_CLASSES = [
  RemotiveProvider,
  RemoteOkProvider,
  HimalayasProvider,
  JobicyProvider,
  WeWorkRemotelyProvider,
  GetOnBoardProvider,
  JSearchAggregatorProvider,
  LinkedInGuestProvider,
  ComputrabajoProvider,
];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      envFilePath: '.env',
    }),
    ScheduleModule.forRoot(),
  ],
  controllers: [HealthController, JobsController],
  providers: [
    // All provider classes (NestJS DI)
    ...ALL_PROVIDER_CLASSES,

    // Multi-inject token so orchestrator receives all providers
    {
      provide: JOB_PROVIDERS,
      useFactory: (
        remotive: RemotiveProvider,
        remoteok: RemoteOkProvider,
        himalayas: HimalayasProvider,
        jobicy: JobicyProvider,
        wwr: WeWorkRemotelyProvider,
        gob: GetOnBoardProvider,
        jsearch: JSearchAggregatorProvider,
        linkedin: LinkedInGuestProvider,
        computrabajo: ComputrabajoProvider,
      ) => [remotive, remoteok, himalayas, jobicy, wwr, gob, jsearch, linkedin, computrabajo],
      inject: ALL_PROVIDER_CLASSES,
    },

    // Storage — select implementation based on env
    {
      provide: SEEN_JOBS_REPOSITORY,
      useFactory: (config: ConfigService) => {
        const connectionString = config.get<string>('AZURE_STORAGE_CONNECTION_STRING', '');
        if (connectionString) {
          return new AzureTableSeenJobsRepository(config);
        }
        return new FileSeenJobsRepository(config);
      },
      inject: [ConfigService],
    },

    // Matching
    JobNormalizerService,
    ProfileMatcherService,
    ContactExtractorService,

    // Notifications
    EmailTemplateBuilder,
    EmailService,

    // Orchestration
    JobSearchOrchestrator,
    DailySearchCron,
  ],
})
export class AppModule {}

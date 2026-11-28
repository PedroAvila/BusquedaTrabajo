import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { JobSearchOrchestrator } from './job-search-orchestrator.service';

@Injectable()
export class DailySearchCron {
  private readonly logger = new Logger(DailySearchCron.name);

  constructor(
    private readonly orchestrator: JobSearchOrchestrator,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Internal cron as backup — normally the Azure Function Timer Trigger is used.
   * Controlled by ENABLE_INTERNAL_CRON env variable.
   * Default expression: 08:00 AM America/Lima every day.
   */
  @Cron(process.env.CRON_EXPRESSION || '0 8 * * *', {
    name: 'daily-job-search',
    timeZone: process.env.TIMEZONE || 'America/Lima',
  })
  async handleCron() {
    const enabled = this.configService.get<boolean>('ENABLE_INTERNAL_CRON', false);
    if (!enabled) {
      this.logger.debug('Internal cron is disabled (ENABLE_INTERNAL_CRON=false). Skipping.');
      return;
    }
    this.logger.log('Internal cron triggered — starting job search...');
    await this.orchestrator.run();
  }
}

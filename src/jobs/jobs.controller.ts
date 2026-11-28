import {
  Controller,
  Post,
  Headers,
  UnauthorizedException,
  HttpCode,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobSearchOrchestrator } from './job-search-orchestrator.service';

@Controller('jobs')
export class JobsController {
  private readonly logger = new Logger(JobsController.name);

  constructor(
    private readonly orchestrator: JobSearchOrchestrator,
    private readonly configService: ConfigService,
  ) {}

  /**
   * POST /jobs/run
   * Protected by x-api-key header. Called by the Azure Function Timer Trigger daily
   * or manually for testing.
   */
  @Post('run')
  @HttpCode(200)
  async run(@Headers('x-api-key') apiKey: string) {
    const expected = this.configService.get<string>('TRIGGER_API_KEY', '');
    if (!expected || apiKey !== expected) {
      throw new UnauthorizedException('Invalid or missing x-api-key header.');
    }

    this.logger.log('POST /jobs/run triggered.');
    const result = await this.orchestrator.run();
    return {
      status: 'ok',
      ...result,
      ranAt: result.ranAt.toISOString(),
    };
  }
}

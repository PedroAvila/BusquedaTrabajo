import { app, InvocationContext, Timer } from '@azure/functions';
import axios from 'axios';

/**
 * Fires daily at 08:00 AM America/Lima (UTC-5) → 13:00 UTC
 * NCRONTAB format: "0 0 13 * * *"
 *
 * Environment variables required in Azure Function App Settings:
 *   JOB_BOT_BASE_URL  — URL of the NestJS App Service (e.g. https://job-bot.azurewebsites.net)
 *   JOB_BOT_API_KEY   — Must match TRIGGER_API_KEY in the NestJS app
 *   REQUEST_TIMEOUT_MS — Optional, default 120000ms
 */
app.timer('dailyJobSearchTrigger', {
  schedule: '0 0 13 * * *',
  runOnStartup: false,
  handler: async (_timer: Timer, context: InvocationContext) => {
    const baseUrl = process.env.JOB_BOT_BASE_URL;
    const apiKey = process.env.JOB_BOT_API_KEY;
    const timeoutMs = parseInt(process.env.REQUEST_TIMEOUT_MS ?? '120000', 10);

    if (!baseUrl || !apiKey) {
      context.error('JOB_BOT_BASE_URL and JOB_BOT_API_KEY must be set in app settings.');
      return;
    }

    const url = `${baseUrl.replace(/\/$/, '')}/jobs/run`;
    context.log(`Triggering job search: POST ${url}`);

    try {
      const response = await axios.post(url, null, {
        headers: { 'x-api-key': apiKey },
        timeout: timeoutMs,
      });

      const data = response.data as {
        newJobs?: number;
        totalFetched?: number;
        emailSent?: boolean;
      };

      context.log(
        `Job search completed — newJobs=${data.newJobs}, totalFetched=${data.totalFetched}, emailSent=${data.emailSent}`,
      );
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        context.error(`Failed to trigger job search: ${err.message} (status=${err.response?.status})`);
      } else {
        context.error(`Unexpected error: ${String(err)}`);
      }
      // Don't re-throw — let Azure Functions handle retry policy via host.json if needed
    }
  },
});

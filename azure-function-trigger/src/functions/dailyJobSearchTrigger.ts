import { app, InvocationContext, Timer } from '@azure/functions';
import { runJobSearch } from '../core/run-job-search';

/**
 * Fires daily at 08:00 AM America/Lima (UTC-5) → 13:00 UTC.
 * NCRONTAB format: "0 0 13 * * *"
 */
app.timer('dailyJobSearchTrigger', {
  schedule: '0 0 13 * * *',
  runOnStartup: false,
  handler: async (_timer: Timer, context: InvocationContext) => {
    context.log('Daily job search triggered.');
    await runJobSearch(context);
  },
});

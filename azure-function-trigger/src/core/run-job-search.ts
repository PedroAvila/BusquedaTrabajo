import type { InvocationContext } from '@azure/functions';
import { loadConfig, validateConfig } from './config';
import { createJobSearchRunner } from './composition-root';
import {
  JobSearchService,
  RunSummary,
  summarizeRun,
} from './job-search.service';

let isRunning = false;
let runnerPromise: Promise<JobSearchService> | undefined;

/**
 * Shared entry point for both the daily timer and the manual HTTP trigger.
 * The in-memory guard prevents overlapping runs within the same instance.
 */
export async function runJobSearch(
  context?: InvocationContext,
): Promise<RunSummary> {
  if (isRunning) {
    throw new Error('A job search run is already in progress.');
  }

  isRunning = true;

  try {
    const config = loadConfig();
    validateConfig(config);

    if (!runnerPromise) {
      runnerPromise = createJobSearchRunner(config);
    }

    let runner: JobSearchService;
    try {
      runner = await runnerPromise;
    } catch (error) {
      // Do not cache a failed initialization; the next invocation can retry.
      runnerPromise = undefined;
      throw error;
    }

    const result = await runner.run();
    const summary = summarizeRun(result);

    if (context) {
      context.log(`Job search summary: ${JSON.stringify(summary)}`);
    } else {
      console.log(`Job search summary: ${JSON.stringify(summary)}`);
    }

    return summary;
  } catch (error) {
    if (context) {
      context.error('Job search failed', error);
    } else {
      console.error('Job search failed', error);
    }
    throw error;
  } finally {
    isRunning = false;
  }
}

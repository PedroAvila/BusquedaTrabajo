import {
  app,
  HttpRequest,
  HttpResponseInit,
  InvocationContext,
} from '@azure/functions';
import { runJobSearch } from '../core/run-job-search';

/**
 * Manual trigger for testing. Protected by the native Azure Functions
 * function key (authLevel: 'function'), so no custom x-api-key is needed.
 *
 * POST /api/jobs/run?code=<function-key>
 */
app.http('manualJobSearchTrigger', {
  methods: ['POST'],
  authLevel: 'function',
  route: 'jobs/run',
  handler: async (
    _request: HttpRequest,
    context: InvocationContext,
  ): Promise<HttpResponseInit> => {
    context.log('Manual job search triggered.');

    try {
      const summary = await runJobSearch(context);
      return { status: 200, jsonBody: summary };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = message.includes('already in progress') ? 409 : 500;
      return { status, jsonBody: { error: message } };
    }
  },
});

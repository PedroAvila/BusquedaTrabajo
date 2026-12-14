import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { JSearchAggregatorProvider } from '../src/core/providers/implementations/jsearch-aggregator.provider';
import { JSEARCH_COUNTRIES_PER_RUN } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    requestTimeoutMs: 15000,
    jsearchApiKey: 'rapidapi-key',
    ...overrides,
  } as AppConfig;
}

describe('JSearchAggregatorProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it('is disabled without a RapidAPI key', () => {
    const provider = new JSearchAggregatorProvider(
      makeConfig({ jsearchApiKey: '' }),
    );

    expect(provider.isEnabled()).toBe(false);
  });

  it('sends the rotating country queries and maps their country names', async () => {
    mockedGet.mockResolvedValue({
      data: {
        data: [
          {
            job_id: 'job-1',
            job_title: 'Senior .NET Developer',
            employer_name: 'Acme',
            job_apply_link: 'https://example.com/job/1',
            job_country: 'RS',
            job_city: 'Belgrade',
            job_is_remote: true,
            job_description: 'C# .NET Azure',
          },
        ],
      },
    });

    const result = await new JSearchAggregatorProvider(
      makeConfig(),
    ).fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledTimes(2 + JSEARCH_COUNTRIES_PER_RUN);
    expect(mockedGet).toHaveBeenCalledWith(
      'https://jsearch.p.rapidapi.com/search',
      expect.objectContaining({
        params: expect.objectContaining({
          remote_jobs_only: 'true',
          date_posted: '7days',
          page: '1',
        }),
      }),
    );
    expect(result.jobs[0]).toMatchObject({
      location: 'Belgrade, Serbia',
      remoteType: 'remote',
    });
  });
});

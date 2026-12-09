import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { AdzunaProvider } from '../src/core/providers/implementations/adzuna.provider';
import { ADZUNA_COUNTRIES } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    requestTimeoutMs: 15000,
    adzunaAppId: 'app-id',
    adzunaAppKey: 'app-key',
    ...overrides,
  } as AppConfig;
}

describe('AdzunaProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: {
        results: [
          {
            id: 123,
            title: 'Senior .NET Developer',
            description: 'C# .NET Azure. This role is fully remote.',
            redirect_url: 'https://www.adzuna.co.uk/jobs/land/ad/123',
            created: '2026-12-01T08:00:00Z',
            company: { display_name: 'Acme' },
            location: { display_name: 'London' },
            category: { label: 'IT Jobs' },
            salary_min: 60000,
            salary_max: 80000,
          },
        ],
      },
    });
  });

  it('is disabled without Adzuna credentials', () => {
    const provider = new AdzunaProvider(
      makeConfig({ adzunaAppId: '', adzunaAppKey: '' }),
    );

    expect(provider.isEnabled()).toBe(false);
  });

  it('queries every target country and maps the results', async () => {
    const provider = new AdzunaProvider(makeConfig());

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledTimes(ADZUNA_COUNTRIES.length);
    expect(mockedGet).toHaveBeenCalledWith(
      'https://api.adzuna.com/v1/api/jobs/gb/search/1',
      expect.objectContaining({
        params: expect.objectContaining({
          app_id: 'app-id',
          app_key: 'app-key',
          what: '.NET',
        }),
      }),
    );
    expect(result.jobs[0]).toMatchObject({
      title: 'Senior .NET Developer',
      company: 'Acme',
      location: 'London, United Kingdom',
      remoteType: 'remote',
      source: 'Adzuna (Europe/US/CA/AU) United Kingdom',
      salary: '60000 - 80000',
    });
  });
});

import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { LandingJobsProvider } from '../src/core/providers/implementations/landing-jobs.provider';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

describe('LandingJobsProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: [
        {
          id: 19066,
          title: 'Senior .NET Developer',
          url: 'https://landing.jobs/at/acme/senior-net-developer-lisbon-2026',
          remote: true,
          locations: [{ city: 'Lisbon', country_code: 'PT' }],
          role_description: '<p>C# .NET Azure backend</p>',
          main_requirements: '<li>SQL Server</li>',
          tags: ['C#', '.NET'],
          published_at: '2026-12-01T09:38:38.127Z',
          gross_salary_low: 50000,
          gross_salary_high: 60000,
          currency_code: 'EUR',
        },
      ],
    });
  });

  it('maps Landing.jobs offers with country names and company slug', async () => {
    const provider = new LandingJobsProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledWith(
      'https://landing.jobs/api/v1/jobs',
      expect.objectContaining({
        params: expect.objectContaining({ remote: true }),
      }),
    );
    expect(result.jobs[0]).toMatchObject({
      externalId: '19066',
      title: 'Senior .NET Developer',
      company: 'acme',
      location: 'Lisbon, Portugal',
      remoteType: 'remote',
      salary: 'EUR 50000 - 60000',
    });
    expect(result.jobs[0].tags).toEqual(expect.arrayContaining(['Europe']));
  });
});

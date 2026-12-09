import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { JobTechSwedenProvider } from '../src/core/providers/implementations/jobtech-sweden.provider';
import { JOBTECH_QUERIES } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

describe('JobTechSwedenProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: {
        hits: [
          {
            id: '31809273',
            headline: '.NET Utvecklare',
            webpage_url:
              'https://arbetsformedlingen.se/platsbanken/annonser/31809273',
            description: { text: 'C# .NET Azure distans.' },
            employer: { name: 'Deploja AB', url: 'https://deploja.test' },
            workplace_model: { label: 'Distans' },
            workplace_address: { city: 'Stockholm', country: 'Sverige' },
            application_details: { url: 'https://deploja.test/apply' },
            publication_date: '2026-12-03T10:03:00',
            occupation: { label: 'Systemutvecklare' },
          },
        ],
      },
    });
  });

  it('maps official Swedish offers and detects remote work', async () => {
    const provider = new JobTechSwedenProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledTimes(JOBTECH_QUERIES.length);
    expect(result.jobs[0]).toMatchObject({
      externalId: '31809273',
      title: '.NET Utvecklare',
      company: 'Deploja AB',
      location: 'Stockholm, Sverige',
      remoteType: 'remote',
      applyUrl: 'https://deploja.test/apply',
    });
    expect(result.jobs[0].tags).toEqual(
      expect.arrayContaining(['Sweden', 'Systemutvecklare']),
    );
  });
});

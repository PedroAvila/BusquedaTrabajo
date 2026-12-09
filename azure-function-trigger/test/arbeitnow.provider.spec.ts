import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { ArbeitnowProvider } from '../src/core/providers/implementations/arbeitnow.provider';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

describe('ArbeitnowProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: {
        data: [
          {
            slug: 'remote-net-developer-123',
            company_name: 'Acme GmbH',
            title: 'Senior .NET Developer',
            description: '<p>C# .NET Azure backend</p>',
            remote: true,
            url: 'https://www.arbeitnow.com/jobs/companies/acme/remote-net-developer-123',
            tags: ['Remote'],
            location: 'Remote job',
            created_at: 1796820704,
          },
        ],
      },
    });
  });

  it('maps German offers and appends the country to the location', async () => {
    const provider = new ArbeitnowProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0]).toMatchObject({
      externalId: 'remote-net-developer-123',
      title: 'Senior .NET Developer',
      company: 'Acme GmbH',
      location: 'Remote job, Germany',
      remoteType: 'remote',
    });
    expect(result.jobs[0].tags).toEqual(expect.arrayContaining(['Germany']));
  });
});

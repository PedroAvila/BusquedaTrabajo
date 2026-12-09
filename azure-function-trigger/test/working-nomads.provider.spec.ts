import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { WorkingNomadsProvider } from '../src/core/providers/implementations/working-nomads.provider';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

describe('WorkingNomadsProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: [
        {
          url: 'https://www.workingnomads.com/job/go/2083667/',
          title: 'Senior C# .NET Developer',
          description: '<p>C# .NET Azure backend</p>',
          company_name: 'Acme',
          category_name: 'Development',
          tags: 'c#,dotnet',
          location: 'Worldwide',
          pub_date: '2026-12-09T04:00:51-05:00',
        },
      ],
    });
  });

  it('maps remote jobs and splits comma-separated tags', async () => {
    const provider = new WorkingNomadsProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(result.jobs[0]).toMatchObject({
      title: 'Senior C# .NET Developer',
      company: 'Acme',
      location: 'Worldwide',
      remoteType: 'remote',
    });
    expect(result.jobs[0].tags).toEqual(
      expect.arrayContaining(['c#', 'dotnet', 'Development']),
    );
  });
});

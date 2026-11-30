import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { GetOnBoardProvider } from '../src/core/providers/implementations/getonboard.provider';
import { GETONBOARD_QUERIES } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

const API_ITEM = {
  id: 'job-1',
  attributes: {
    title: 'Desarrollador Backend NestJS',
    description: '<ul><li>NestJS, Node.js and TypeScript</li></ul>',
    functions: 'Build APIs REST for the product team.',
    desirable: 'Azure and SQL Server experience.',
    remote: true,
    remote_zone: 'LATAM',
    published_at: 1795442745,
    min_salary: 2000,
    max_salary: 3000,
    company: {
      data: {
        attributes: {
          name: 'Acme',
          web: 'https://acme.test',
        },
      },
    },
  },
  links: {
    public_url: 'https://www.getonbrd.com/jobs/job-1',
  },
};

describe('GetOnBoardProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({ data: { data: [API_ITEM] } });
  });

  it('queries each stack and deduplicates results', async () => {
    const provider = new GetOnBoardProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledTimes(GETONBOARD_QUERIES.length);
    expect(mockedGet).toHaveBeenCalledWith(
      'https://www.getonbrd.com/api/v0/search/jobs',
      expect.objectContaining({
        params: expect.objectContaining({
          query: GETONBOARD_QUERIES[0],
          per_page: 50,
        }),
      }),
    );
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0]).toMatchObject({
      externalId: 'job-1',
      title: 'Desarrollador Backend NestJS',
      company: 'Acme',
      companyUrl: 'https://acme.test',
      location: 'Remote (LATAM)',
      remoteType: 'remote',
      salary: 'USD 2000 - 3000',
    });
    expect(result.jobs[0].description).toContain('Build APIs REST');
    expect(result.jobs[0].description).toContain('Azure and SQL Server');
  });
});

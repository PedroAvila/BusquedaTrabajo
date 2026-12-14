import axios from 'axios';
import { AppConfig } from '../src/core/config';
import {
  decodeGreenhouseHtml,
  GreenhouseProvider,
  isGreenhouseLocationInScope,
  matchesGreenhouseTitle,
} from '../src/core/providers/implementations/greenhouse.provider';
import { GREENHOUSE_SOURCE } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

const BOARD_RESPONSE = {
  jobs: [
    {
      id: 101,
      title: 'Senior Backend Engineer',
      absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/101',
      location: { name: 'Remote - USA' },
      company_name: 'Acme',
      updated_at: '2026-12-10T10:00:00-05:00',
    },
    {
      id: 102,
      title: 'Account Executive',
      absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/102',
      location: { name: 'Remote - USA' },
      company_name: 'Acme',
    },
    {
      id: 103,
      title: 'Backend Engineer',
      absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/103',
      location: { name: 'Remote - United Kingdom' },
      company_name: 'Acme',
    },
    {
      id: 104,
      title: 'Backend Engineer',
      absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/104',
      location: { name: 'Remote - Mexico' },
      company_name: 'Acme',
    },
  ],
};

function detailResponse(id: number, location: string) {
  return {
    id,
    title: id === 101 ? 'Senior Backend Engineer' : 'Backend Engineer',
    absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${id}`,
    location: { name: location },
    company_name: 'Acme',
    first_published: '2026-12-01T08:00:00-05:00',
    content:
      '&lt;div&gt;&lt;p&gt;Build APIs with .NET, C# and Azure.&lt;/p&gt;&lt;/div&gt;',
    departments: [{ name: 'Engineering' }],
  };
}

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    requestTimeoutMs: 15000,
    enableGreenhouse: true,
    greenhouseBoards: ['acme'],
    ...overrides,
  } as AppConfig;
}

describe('GreenhouseProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockImplementation(async (url: string) => {
      if (url.endsWith('/acme/jobs')) {
        return { data: BOARD_RESPONSE };
      }
      if (url.endsWith('/acme/jobs/101')) {
        return { data: detailResponse(101, 'Remote - USA') };
      }
      if (url.endsWith('/acme/jobs/104')) {
        return { data: detailResponse(104, 'Remote - Mexico') };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
  });

  it('filters by backend title and LATAM/USA scope, then loads details', async () => {
    const provider = new GreenhouseProvider(makeConfig());

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(result.jobs).toHaveLength(2);
    expect(result.jobs.map((job) => job.externalId)).toEqual(
      expect.arrayContaining(['acme:101', 'acme:104']),
    );

    const usaJob = result.jobs.find((job) => job.externalId === 'acme:101');
    expect(usaJob).toMatchObject({
      source: GREENHOUSE_SOURCE,
      title: 'Senior Backend Engineer',
      company: 'Acme',
      location: 'Remote - USA',
      remoteType: 'remote',
      sourceScope: 'greenhouse-latam',
    });
    expect(usaJob?.description).toContain('.NET');
    expect(usaJob?.description).not.toContain('&lt;');
    expect(usaJob?.tags).toEqual(
      expect.arrayContaining(['Greenhouse', 'LATAM', 'Engineering']),
    );
    expect(mockedGet).toHaveBeenCalledTimes(3);
  });

  it('skips all requests when the source is disabled', async () => {
    const provider = new GreenhouseProvider(
      makeConfig({ enableGreenhouse: false }),
    );

    const result = await provider.fetchJobs();

    expect(result.status).toBe('skipped');
    expect(result.jobs).toHaveLength(0);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('tolerates boards that fail while returning the others', async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes('/broken/jobs')) throw new Error('HTTP 500');
      if (url.endsWith('/acme/jobs')) return { data: BOARD_RESPONSE };
      if (url.endsWith('/acme/jobs/101')) {
        return { data: detailResponse(101, 'Remote - USA') };
      }
      if (url.endsWith('/acme/jobs/104')) {
        return { data: detailResponse(104, 'Remote - Mexico') };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const provider = new GreenhouseProvider(
      makeConfig({ greenhouseBoards: ['acme', 'broken'] }),
    );

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(result.jobs).toHaveLength(2);
    expect(result.message).toContain('1/2');
  });
});

describe('Greenhouse helpers', () => {
  it('decodes the escaped HTML returned by the API', () => {
    expect(decodeGreenhouseHtml('&lt;p&gt;C# &amp; .NET&lt;/p&gt;')).toBe(
      '<p>C# & .NET</p>',
    );
    expect(decodeGreenhouseHtml('&#39;quoted&#39;')).toBe("'quoted'");
  });

  it('recognizes the requested title patterns', () => {
    expect(matchesGreenhouseTitle('Backend Engineer')).toBe(true);
    expect(matchesGreenhouseTitle('Senior .NET Developer')).toBe(true);
    expect(matchesGreenhouseTitle('Account Executive')).toBe(false);
  });

  it('keeps only USA, Mexico, South America and global remote locations', () => {
    expect(isGreenhouseLocationInScope('Remote - USA')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote - U.S.')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote - Mexico')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote - Brazil')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote - Argentina')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote')).toBe(true);
    expect(isGreenhouseLocationInScope('Remote - United Kingdom')).toBe(false);
    expect(isGreenhouseLocationInScope('Remote - Canada')).toBe(false);
  });
});

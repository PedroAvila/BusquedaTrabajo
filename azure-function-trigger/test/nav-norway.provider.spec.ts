import axios from 'axios';
import { AppConfig } from '../src/core/config';
import { NavNorwayProvider } from '../src/core/providers/implementations/nav-norway.provider';
import { NAV_QUERIES } from '../src/core/search-queries.config';

jest.mock('axios');

const mockedGet = axios.get as unknown as jest.Mock;

describe('NavNorwayProvider', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({
      data: {
        hits: {
          hits: [
            {
              _source: {
                uuid: '2e922010-9cc4-450a-be6d-f8181aef220a',
                title: 'Backend-utvikler',
                businessName: 'Statsbygg',
                locationList: [{ city: 'OSLO', country: 'NORGE' }],
                generatedSearchMetadata: {
                  shortSummary: 'Hjemmekontor. C# .NET Azure backend.',
                },
                properties: {
                  searchtagsai: ['C#', '.NET', 'Azure'],
                },
                occupationList: [{ level1: 'IT', level2: 'Utvikling' }],
                published: '2026-12-01T18:00:00-05:00',
              },
            },
          ],
        },
      },
    });
  });

  it('maps NAV offers and detects Norwegian home-office wording', async () => {
    const provider = new NavNorwayProvider({
      requestTimeoutMs: 15000,
    } as AppConfig);

    const result = await provider.fetchJobs();

    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledTimes(NAV_QUERIES.length);
    expect(result.jobs[0]).toMatchObject({
      externalId: '2e922010-9cc4-450a-be6d-f8181aef220a',
      title: 'Backend-utvikler',
      company: 'Statsbygg',
      location: 'OSLO, NORGE',
      remoteType: 'remote',
      url: 'https://arbeidsplassen.nav.no/stillinger/stilling/2e922010-9cc4-450a-be6d-f8181aef220a',
    });
    expect(result.jobs[0].tags).toEqual(
      expect.arrayContaining(['C#', '.NET', 'Norway']),
    );
  });
});

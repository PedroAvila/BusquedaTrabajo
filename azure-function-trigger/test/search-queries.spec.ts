import {
  ADZUNA_COUNTRIES,
  buildComputrabajoUrl,
  COMPUTRABAJO_LIMA_SLUGS,
  COMPUTRABAJO_SEARCHES,
  COMPUTRABAJO_SLUGS,
  GETONBOARD_QUERIES,
  JOBICY_GEOS,
  JSEARCH_QUERIES,
  LINKEDIN_QUERIES,
  QUERY_CATALOG,
  SEARCH_QUERIES,
} from '../src/core/search-queries.config';

describe('search query catalog', () => {
  it('covers dotnet, node and backend in English and Spanish', () => {
    for (const stack of ['dotnet', 'node', 'backend'] as const) {
      expect(QUERY_CATALOG[stack].en.length).toBeGreaterThan(0);
      expect(QUERY_CATALOG[stack].es.length).toBeGreaterThan(0);
    }
  });

  it('contains the main title phrases', () => {
    const texts = SEARCH_QUERIES.map((query) => query.text);

    expect(texts).toEqual(
      expect.arrayContaining([
        '.NET Developer',
        'Senior .NET Developer',
        'C# Developer',
        'C# Backend Developer',
        'Desarrollador .NET',
        'Desarrollador Backend .NET',
        'Node Developer',
        'Node.js Developer',
        'NestJS Developer',
        'TypeScript Backend Developer',
        'Desarrollador Node',
        'Desarrollador Backend Node',
        'Backend Developer',
        'Senior Backend Developer',
        'Backend Engineer',
        'Software Engineer Backend',
        'Desarrollador Backend',
      ]),
    );
  });

  it('has no duplicated titles or the "nesjs" typo', () => {
    const texts = SEARCH_QUERIES.map((query) => query.text);

    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.some((text) => /nesjs/i.test(text))).toBe(false);
  });

  it('uses exact phrases for LinkedIn', () => {
    expect(LINKEDIN_QUERIES.length).toBeGreaterThan(0);

    for (const query of LINKEDIN_QUERIES) {
      expect(query.startsWith('"') && query.endsWith('"')).toBe(true);
    }
  });

  it('keeps string portal lists unique and free of typos', () => {
    const lists = [LINKEDIN_QUERIES, GETONBOARD_QUERIES, COMPUTRABAJO_SLUGS];

    for (const list of lists) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
      for (const query of list) {
        expect(/nesjs/i.test(query)).toBe(false);
      }
    }
  });

  it('builds remote and Lima Computrabajo URLs', () => {
    expect(buildComputrabajoUrl('nestjs')).toBe(
      'https://pe.computrabajo.com/trabajo-de-nestjs-en-remoto',
    );
    expect(buildComputrabajoUrl('node-js')).toBe(
      'https://pe.computrabajo.com/trabajo-de-node-js-en-remoto',
    );
    expect(buildComputrabajoUrl('net', 'lima')).toBe(
      'https://pe.computrabajo.com/trabajo-de-net-en-lima',
    );
    expect(COMPUTRABAJO_SLUGS).toEqual(
      expect.arrayContaining([
        'net',
        'c-sharp',
        'node-js',
        'nestjs',
        'typescript',
        'backend',
      ]),
    );
    expect(COMPUTRABAJO_LIMA_SLUGS).toEqual(
      expect.arrayContaining(['net', 'c-sharp', 'backend']),
    );
    expect(
      COMPUTRABAJO_SEARCHES.some((search) => search.scope === 'lima'),
    ).toBe(true);
  });

  it('keeps JSearch queries remote-oriented and country-aware', () => {
    const keys = JSEARCH_QUERIES.map(
      (query) => `${query.country ?? 'global'}::${query.text}`,
    );

    expect(new Set(keys).size).toBe(keys.length);
    expect(JSEARCH_QUERIES.some((query) => /remote/i.test(query.text))).toBe(
      true,
    );
    expect(JSEARCH_QUERIES.some((query) => query.country === 'ie')).toBe(true);
    expect(JSEARCH_QUERIES.some((query) => query.country === 'ee')).toBe(true);
    expect(JSEARCH_QUERIES.some((query) => query.country === 'mt')).toBe(true);
  });

  it('covers LATAM and Europe with Jobicy and the target countries with Adzuna', () => {
    expect(JOBICY_GEOS).toEqual(expect.arrayContaining(['latam', 'europe']));
    expect(ADZUNA_COUNTRIES).toEqual(
      expect.arrayContaining(['gb', 'de', 'fr', 'pl', 'au', 'ca', 'us']),
    );
  });
});

import {
  buildComputrabajoUrl,
  COMPUTRABAJO_SLUGS,
  GETONBOARD_QUERIES,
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

  it('keeps every portal list unique and free of typos', () => {
    const lists = [
      LINKEDIN_QUERIES,
      JSEARCH_QUERIES,
      GETONBOARD_QUERIES,
      COMPUTRABAJO_SLUGS,
    ];

    for (const list of lists) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
      for (const query of list) {
        expect(/nesjs/i.test(query)).toBe(false);
      }
    }
  });

  it('builds the Computrabajo slug URLs', () => {
    expect(buildComputrabajoUrl('nestjs')).toBe(
      'https://pe.computrabajo.com/trabajo-de-nestjs-en-remoto',
    );
    expect(buildComputrabajoUrl('node-js')).toBe(
      'https://pe.computrabajo.com/trabajo-de-node-js-en-remoto',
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
  });

  it('keeps both English and Spanish JSearch queries', () => {
    expect(JSEARCH_QUERIES.some((query) => /remote/i.test(query))).toBe(true);
    expect(JSEARCH_QUERIES.some((query) => /remoto/i.test(query))).toBe(true);
  });
});

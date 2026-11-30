export type QueryLanguage = 'en' | 'es';
export type QueryStack = 'dotnet' | 'node' | 'backend';

export interface SearchQuery {
  readonly stack: QueryStack;
  readonly language: QueryLanguage;
  readonly text: string;
}

/**
 * Single source of truth for the job titles we search on every portal.
 * Keep the language variants because LATAM portals publish in Spanish while
 * remote-first portals usually publish in English.
 */
export const QUERY_CATALOG: Readonly<
  Record<QueryStack, Readonly<Record<QueryLanguage, readonly string[]>>>
> = {
  dotnet: {
    en: [
      '.NET Developer',
      'Senior .NET Developer',
      'C# Developer',
      'C# Backend Developer',
    ],
    es: ['Desarrollador .NET', 'Desarrollador Backend .NET'],
  },
  node: {
    en: [
      'Node Developer',
      'Node.js Developer',
      'NestJS Developer',
      'TypeScript Backend Developer',
    ],
    es: ['Desarrollador Node', 'Desarrollador Backend Node'],
  },
  backend: {
    en: [
      'Backend Developer',
      'Senior Backend Developer',
      'Backend Engineer',
      'Software Engineer Backend',
    ],
    es: ['Desarrollador Backend'],
  },
};

function queriesFor(stack: QueryStack, language: QueryLanguage): SearchQuery[] {
  return QUERY_CATALOG[stack][language].map((text) => ({
    stack,
    language,
    text,
  }));
}

/** Flat catalog used by aggregators that accept a free-text query. */
export const SEARCH_QUERIES: readonly SearchQuery[] = [
  ...queriesFor('dotnet', 'en'),
  ...queriesFor('dotnet', 'es'),
  ...queriesFor('node', 'en'),
  ...queriesFor('node', 'es'),
  ...queriesFor('backend', 'en'),
  ...queriesFor('backend', 'es'),
];

/**
 * LinkedIn's guest search works better with exact phrases. It also returns
 * cards without a description, so we only use queries that put the stack in
 * the title. Generic "Backend Developer" results would be dropped later by
 * the must-have stack gate.
 */
export const LINKEDIN_QUERIES = [
  '".NET Developer"',
  '"C# Developer"',
  '"NestJS Developer"',
  '"Node.js Developer"',
];

/**
 * JSearch queries are sent to a Google Jobs style parser. Four queries keep
 * us inside the common free-tier quota (4 requests/day ≈ 120/month).
 */
export const JSEARCH_QUERIES = [
  '".NET Developer" remote LATAM',
  '"C# Developer" remote',
  '"NestJS Developer" remote',
  '"Desarrollador Backend" remoto',
];

/**
 * Computrabajo does not accept a keywords parameter. Its search pages use
 * the "trabajo-de-<slug>-en-remoto" URL shape, so each stack is translated
 * into a slug instead of a quoted phrase.
 */
export const COMPUTRABAJO_SLUGS = [
  'net',
  'c-sharp',
  'node-js',
  'nestjs',
  'typescript',
  'backend',
];

const COMPUTRABAJO_BASE_URL = 'https://pe.computrabajo.com';

export function buildComputrabajoUrl(slug: string): string {
  return `${COMPUTRABAJO_BASE_URL}/trabajo-de-${slug}-en-remoto`;
}

/**
 * GetOnBoard exposes a public search endpoint. It returns full descriptions,
 * so it is safe to include generic backend queries here. "dotnet" returns
 * zero results; "c#" is the term that actually matches .NET postings.
 */
export const GETONBOARD_QUERIES = [
  'c#',
  'nestjs',
  'node.js',
  'typescript',
  'backend',
  'desarrollador backend',
];

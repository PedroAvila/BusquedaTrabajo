export type QueryLanguage = 'en' | 'es';
export type QueryStack = 'dotnet' | 'node' | 'backend';

export interface SearchQuery {
  readonly stack: QueryStack;
  readonly language: QueryLanguage;
  readonly text: string;
  /** Optional ISO country for aggregators such as JSearch. */
  readonly country?: string;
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
 * JSearch global queries. Adzuna and the local European boards cover some
 * markets when configured, while the public remote feeds already cover the
 * world, so only two global/LATAM queries are sent.
 */
const JSEARCH_GLOBAL_QUERIES: readonly SearchQuery[] = [
  {
    stack: 'dotnet',
    language: 'en',
    text: '".NET Developer" remote LATAM',
  },
  {
    stack: 'dotnet',
    language: 'en',
    text: '"C# Developer" remote worldwide',
  },
];

/**
 * Countries whose local market is searched with JSearch (Google Jobs) by ISO
 * code. `ie`, `ee` and `mt` were the original Adzuna gaps. `rs`, `ch`, `at`,
 * `be`, `au`, `pl`, `hu`, `dk` and `nl` are the European markets requested for
 * remote work from Peru. `ch`, `at`, `be`, `au`, `pl` and `nl` are also queried
 * through Adzuna when credentials are configured; the fingerprint
 * deduplication removes the overlap.
 */
export const JSEARCH_COUNTRY_CODES = [
  'ie',
  'ee',
  'mt',
  'rs',
  'ch',
  'at',
  'be',
  'au',
  'pl',
  'hu',
  'dk',
  'nl',
] as const;

/**
 * Country queries sent per run. Two global + three country queries keep the
 * free RapidAPI quota (≈150 requests/month) safe. The pool rotates by UTC
 * day, so every country is queried every few runs instead of exhausting the
 * quota with a single long list.
 */
export const JSEARCH_COUNTRIES_PER_RUN = 3;

function jsearchCountryQuery(country: string): SearchQuery {
  return {
    stack: 'backend',
    language: 'en',
    text: '"Backend Developer" remote',
    country,
  };
}

/**
 * Builds the JSearch queries for a run. `date` is injectable so tests can
 * verify the rotation; the provider calls it with the current date.
 */
export function buildJSearchQueries(date: Date = new Date()): SearchQuery[] {
  const dayIndex = Math.floor(date.getTime() / 86_400_000);
  const countries = Array.from(
    { length: JSEARCH_COUNTRIES_PER_RUN },
    (_, offset) =>
      JSEARCH_COUNTRY_CODES[(dayIndex + offset) % JSEARCH_COUNTRY_CODES.length],
  );

  return [...JSEARCH_GLOBAL_QUERIES, ...countries.map(jsearchCountryQuery)];
}

/** Full JSearch catalog (every country) for documentation and tests. */
export const JSEARCH_QUERIES: readonly SearchQuery[] = [
  ...JSEARCH_GLOBAL_QUERIES,
  ...JSEARCH_COUNTRY_CODES.map(jsearchCountryQuery),
];

/**
 * Computrabajo does not accept a keywords parameter. Its search pages use
 * the "trabajo-de-<slug>-en-remoto" URL shape for remote roles and
 * "trabajo-de-<slug>-en-lima" for Lima (where hybrid roles appear).
 */
export const COMPUTRABAJO_SLUGS = [
  'net',
  'c-sharp',
  'node-js',
  'nestjs',
  'typescript',
  'backend',
];

/** Only the core stack is searched in Lima to keep the run short. */
export const COMPUTRABAJO_LIMA_SLUGS = ['net', 'c-sharp', 'backend'];

export interface ComputrabajoSearch {
  slug: string;
  scope: 'remote' | 'lima';
}

export const COMPUTRABAJO_SEARCHES: readonly ComputrabajoSearch[] = [
  ...COMPUTRABAJO_SLUGS.map((slug) => ({ slug, scope: 'remote' as const })),
  ...COMPUTRABAJO_LIMA_SLUGS.map((slug) => ({ slug, scope: 'lima' as const })),
];

const COMPUTRABAJO_BASE_URL = 'https://pe.computrabajo.com';

export function buildComputrabajoUrl(
  slug: string,
  scope: 'remote' | 'lima' = 'remote',
): string {
  const suffix = scope === 'lima' ? 'lima' : 'remoto';
  return `${COMPUTRABAJO_BASE_URL}/trabajo-de-${slug}-en-${suffix}`;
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

/**
 * Jobicy accepts a `geo` filter. LATAM is the candidate base; Europe is the
 * international target. Offers that are "Europe only" are later rejected by
 * the geo matcher unless they also mention a global opening (ADR-0003).
 */
export const JOBICY_GEOS = ['latam', 'europe'];

/** JobTech Dev (Arbetsförmedlingen, Sweden) free-text queries. */
export const JOBTECH_QUERIES = ['.NET', 'C#', 'backend'];

/** Arbeidsplassen (NAV, Norway) free-text queries. */
export const NAV_QUERIES = ['utvikler', '.NET'];

/**
 * Adzuna countries covering the target markets. Adzuna requires
 * ADZUNA_APP_ID + ADZUNA_APP_KEY and is skipped when they are missing.
 * Ireland, Malta, Estonia and Scotland are covered by JSearch/Adzuna UK.
 */
export const ADZUNA_COUNTRIES = [
  'gb',
  'de',
  'fr',
  'nl',
  'pl',
  'au',
  'ca',
  'us',
  'es',
  'it',
  'at',
  'be',
  'ch',
] as const;

export const ADZUNA_QUERY = '.NET';

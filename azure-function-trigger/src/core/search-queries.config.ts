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
      'Full Stack .NET',
      'Software Engineer .NET',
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
      'Tech Lead',
    ],
    es: [
      'Desarrollador Backend',
      'Analista Programador',
      'Desarrollador Full Stack',
    ],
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
  '"Full Stack .NET"',
  '"Software Engineer .NET"',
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
  'full-stack',
  'analista-programador',
  'tech-lead',
];

/** Only the core stack is searched in Lima to keep the run short. */
export const COMPUTRABAJO_LIMA_SLUGS = [
  'net',
  'c-sharp',
  'backend',
  'full-stack',
  'analista-programador',
  'tech-lead',
];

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
  'full stack .net',
  'backend engineer',
  'software engineer .net',
  'analista programador',
  'tech lead',
  'desarrollador full stack',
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

/**
 * Greenhouse does not expose a global search endpoint: each company publishes
 * its own board at boards-api.greenhouse.io/v1/boards/{board}/jobs. This source
 * complements the existing portals and covers companies that regularly publish
 * backend roles open to the Americas, Mexico and South America. Offers already
 * returned by another portal are discarded by the orchestrator so the email
 * does not repeat them. Override the list with GREENHOUSE_BOARDS
 * (comma-separated tokens).
 */
export const GREENHOUSE_SOURCE = 'Greenhouse';

export const DEFAULT_GREENHOUSE_BOARDS = [
  'affirm',
  'brex',
  'canonical',
  'circleci',
  'coinbase',
  'cloudflare',
  'datadog',
  'dropbox',
  'fivetran',
  'gitlab',
  'grafanalabs',
  'instacart',
  'lyft',
  'mongodb',
  'okta',
  'pinterest',
  'reddit',
  'singlestore',
  'stripe',
  'twilio',
] as const;

/**
 * Greenhouse boards also publish sales, marketing and support roles. This
 * pre-filter keeps only titles related to the candidate's backend stack before
 * downloading full descriptions.
 */
export const GREENHOUSE_TITLE_PATTERNS = [
  /\bbackend\b/i,
  /\bback[-\s]?end\b/i,
  /\.net\b/i,
  /\bc#/i,
  /\bnode(?:\.js)?\b/i,
  /\bnestjs\b/i,
  /\btypescript\b/i,
] as const;

/**
 * Market scope for this source: USA, Mexico, Central America, the Caribbean
 * and every South American country, plus global remote roles. This is only a
 * pre-filter to avoid downloading unrelated boards; GeoEligibilityService
 * still makes the final eligibility decision.
 */
export const GREENHOUSE_LATAM_LOCATION_PATTERNS = [
  /\blatam\b/i,
  /\blatin\s*america\b/i,
  /\blatinoam[eé]rica\b/i,
  /\bam[eé]rica\s+latina\b/i,
  /\bsouth\s*america\b/i,
  /\bsudam[eé]rica\b/i,
  /\bcentral\s*america\b/i,
  /\bcentroam[eé]rica\b/i,
  /\bcaribbean\b/i,
  /\bcaribe\b/i,
  /\bamericas?\b/i,
  /\bnorth\s*america\b/i,
  /\busa\b/i,
  /\bu\.?\s?s\.?\s?a?\.?(?=\b|$)/i,
  /\bunited\s+states\b/i,
  /\bmexico\b/i,
  /\bm[eé]xico\b/i,
  /\bbrazil\b/i,
  /\bbrasil\b/i,
  /\bargentina\b/i,
  /\bcolombia\b/i,
  /\bchile\b/i,
  /\bper[uú]\b/i,
  /\becuador\b/i,
  /\bbolivia\b/i,
  /\bparaguay\b/i,
  /\buruguay\b/i,
  /\bvenezuela\b/i,
  /\bguyana\b/i,
  /\bsuriname\b/i,
  /\bcosta\s*rica\b/i,
  /\bpanama\b/i,
  /\bpanam[aá]\b/i,
  /\bguatemala\b/i,
  /\bhonduras\b/i,
  /\bel\s*salvador\b/i,
  /\bnicaragua\b/i,
  /\bbelize\b/i,
  /\bdominican\s+republic\b/i,
  /\bpuerto\s*rico\b/i,
] as const;

/**
 * Countries and regions outside this source's requested scope. They are used
 * only to discard boards that publish mostly EMEA/APAC roles. If a location
 * mentions both a target and a non-target country, the target wins.
 */
export const GREENHOUSE_NON_LATAM_LOCATION_PATTERNS = [
  /\bunited\s+kingdom\b/i,
  /\bu\.k\.\b/i,
  /\buk\b/i,
  /\bengland\b/i,
  /\bscotland\b/i,
  /\bireland\b/i,
  /\bgermany\b/i,
  /\bdeutschland\b/i,
  /\bfrance\b/i,
  /\bspain\b/i,
  /\bespa[nñ]a\b/i,
  /\bportugal\b/i,
  /\bpoland\b/i,
  /\bpolska\b/i,
  /\bcanada\b/i,
  /\baustralia\b/i,
  /\bindia\b/i,
  /\bjapan\b/i,
  /\bsingapore\b/i,
  /\bsouth\s*korea\b/i,
  /\bisrael\b/i,
  /\bitaly\b/i,
  /\bitalia\b/i,
  /\bnetherlands\b/i,
  /\bswitzerland\b/i,
  /\bsweden\b/i,
  /\bnorway\b/i,
  /\bdenmark\b/i,
  /\bfinland\b/i,
  /\bbelgium\b/i,
  /\baustria\b/i,
  /\bczech(?:ia)?\b/i,
  /\bromania\b/i,
  /\bukraine\b/i,
  /\bturkey\b/i,
  /\bt[uü]rkiye\b/i,
  /\bemea\b/i,
  /\beurope\b/i,
  /\beuropa\b/i,
  /\bapac\b/i,
  /\basia\b/i,
  /\bafrica\b/i,
  /\bmiddle\s*east\b/i,
  /\buae\b/i,
  /\bdubai\b/i,
] as const;

export const GREENHOUSE_REMOTE_LOCATION_PATTERN =
  /\b(remote|anywhere|worldwide|world\s*wide|global|home\s*based|distributed)\b/i;

export type KeywordStack = 'core' | 'secondary';

export interface WeightedKeyword {
  label: string;
  patterns: RegExp[];
  weight: number;
  /**
   * A required keyword is part of the candidate's must-have stack. At least
   * one required keyword must appear in the offer, otherwise the matcher
   * discards it even if it collects points from cloud or database bonuses.
   */
  required?: boolean;
  /**
   * `core` is the Microsoft/.NET specialty (C#, .NET, ASP.NET). `secondary`
   * is the Node/NestJS/TypeScript stack: it is accepted, but receives less
   * weight and a discount when there is no Microsoft stack in the offer.
   */
  stack?: KeywordStack;
}

/**
 * Technical profile derived from Pedro Avila's CV and project specification:
 * - 10+ years backend developer, Microsoft & .NET ecosystem specialist
 * - C#, .NET Core / .NET 6+, .NET Framework, ASP.NET Web API / MVC, Microservices
 * - Azure (Functions, App Service, API Management, Table Storage, Blob Storage, Azure SQL)
 * - Secondary stack: NestJS, Node.js, TypeScript, Express/Fastify
 * - Databases: SQL Server, Oracle, MySQL
 * - Based in Lima, Peru: remote or hybrid (Lima/Callao) in Peru.
 * - Outside Peru: remote only, and only when the employer allows working
 *   from Peru/LATAM (see ADR-0003).
 */
export const CANDIDATE_PROFILE = {
  mustHaveKeywords: [
    {
      label: 'C#',
      patterns: [/\bc#(?!\w)/i, /\bcsharp\b/i, /\bc\s*sharp\b/i],
      weight: 26,
      required: true,
      stack: 'core',
    },
    {
      label: '.NET',
      patterns: [
        /(?:^|[\s(/,])\.net(?:\s*(?:core|framework|\d+))?/i,
        /\bdotnet\b/i,
        /\bnet\s*(?:core|framework)\b/i,
      ],
      weight: 26,
      required: true,
      stack: 'core',
    },
    {
      label: 'ASP.NET',
      // Generic "Web API" lives in bonusKeywords: it is not enough to open
      // the stack gate (Java/Node offers often say "web APIs" too).
      patterns: [/\basp\.net\b/i, /\basp\s*net\b/i],
      weight: 10,
      required: true,
      stack: 'core',
    },
    {
      label: 'NestJS',
      patterns: [/\bnest\s*\.?\s*js\b/i, /\bnestjs\b/i],
      weight: 14,
      required: true,
      stack: 'secondary',
    },
    {
      label: 'Node.js',
      // Single entry: Node.js, NodeJS and standalone Node are aliases and
      // must not be scored twice when both spellings appear.
      patterns: [/\bnode(?:\.?\s*js)?\b/i],
      weight: 14,
      required: true,
      stack: 'secondary',
    },
    {
      label: 'TypeScript',
      // Secondary signal only: it does not open the stack gate by itself.
      patterns: [/\btypescript\b/i],
      weight: 8,
      stack: 'secondary',
    },
  ] satisfies WeightedKeyword[],
  bonusKeywords: [
    {
      label: 'REST API',
      patterns: [
        /rest(?:ful)?\s*apis?\b/i,
        /\bapis?\s+rest(?:ful)?\b/i,
        /\bservicios?\s+rest(?:ful)?\b/i,
      ],
      weight: 6,
    },
    {
      label: 'Web API',
      patterns: [/\bweb\s*apis?\b/i, /\bwebapi\b/i],
      weight: 5,
    },
    { label: 'Azure', patterns: [/\bazure\b/i], weight: 12 },
    {
      label: 'Azure Functions',
      patterns: [/\bazure\s*functions?\b/i],
      weight: 10,
    },
    {
      label: 'Azure App Service',
      patterns: [/\bapp\s*services?\b/i, /\bappserver\b/i],
      weight: 8,
    },
    {
      label: 'Azure API Management',
      patterns: [/\bapi\s*management\b/i, /\bapim\b/i],
      weight: 7,
    },
    {
      label: 'Azure Storage (Table/Blob)',
      patterns: [
        /\btable\s*storage\b/i,
        /\bblob\s*storage\b/i,
        /\bazure\s*storage\b/i,
      ],
      weight: 8,
    },
    {
      label: 'SQL Server',
      patterns: [/\bsql\s*server\b/i, /\bmssql\b/i, /\bt-sql\b/i],
      weight: 9,
    },
    {
      label: 'Microservices',
      patterns: [/\bmicroservices?\b/i, /\bmicroservicios?\b/i],
      weight: 5,
    },
    { label: 'Docker', patterns: [/\bdocker\b/i], weight: 3 },
    {
      label: 'Entity Framework / LINQ',
      patterns: [
        /\bentity\s*framework\b/i,
        /\bef\s*core\b/i,
        /\blinq\b/i,
        /\bdapper\b/i,
      ],
      weight: 8,
    },
    { label: 'MySQL', patterns: [/\bmysql\b/i], weight: 5 },
    { label: 'Oracle', patterns: [/\boracle\b/i, /\bpl\/sql\b/i], weight: 5 },
  ] satisfies WeightedKeyword[],
  contextKeywords: [
    {
      label: 'Backend Architecture',
      patterns: [
        /\bbackend\b/i,
        /\bback\s*-?\s*end\b/i,
        /\bclean\s*architecture\b/i,
        /\brepository\s*pattern\b/i,
        /\bn-tier\b/i,
      ],
      weight: 10,
    },
    {
      label: 'Semi Senior / Senior / Lead',
      // Pedro's two target levels: semi-senior and senior (including SSR,
      // semisenior and lead/principal variants).
      patterns: [
        /\bsenior\b/i,
        /\bsemi[\s-]?senior\b/i,
        /\bsemisenior\b/i,
        /\bssr\.?\b/i,
        /\bsemi[\s-]?sr\.?\b/i,
        /\bsr\.?\b/i,
        /\blead\b/i,
        /\bprincipal\b/i,
        /\b10\+\s*years\b/i,
      ],
      weight: 8,
    },
    {
      label: 'Banking / Insurance / ERP',
      patterns: [
        /\bbanking\b/i,
        /\bfintech\b/i,
        /\binsurance\b/i,
        /\bseguros\b/i,
        /\berp\b/i,
        /\bbilling\b/i,
      ],
      weight: 4,
    },
  ] satisfies WeightedKeyword[],
  /**
   * Core Microsoft stack presence bonus. Keeps short .NET/C# cards above the
   * threshold even without Azure/SQL/EF details, and favors the primary
   * specialty over Node/NestJS/TypeScript offers.
   */
  coreStackBonus: 8,
  /**
   * Portal cards (especially LinkedIn's guest search) often have no
   * description. A stack keyword in the job title is the strongest available
   * signal. Core .NET/C# gets a larger bonus than the secondary Node stack.
   */
  titleCoreStackBonus: 20,
  titleSecondaryStackBonus: 10,
  titleRolePattern:
    /\b(?:developer|engineer|desarrollador(?:a)?|programador(?:a)?|ingeniero(?:a)?)\b/i,
  /** Title explicitly asks for a backend role, not a generic role. */
  backendTitlePattern: /\b(?:backend|back\s*-?\s*end)\b/i,
  titleRoleBonus: 8,
  /**
   * Secondary stack discount when the offer has no C#/.NET/ASP.NET signal
   * and neither the title nor the role points clearly to backend/Node work.
   * Avoids generic roles where Node or TypeScript appear only in passing.
   */
  secondaryStackPenalty: 15,
  /**
   * Frontend-weighted offers. A frontend framework in the title is rejected
   * when the role is frontend-only or .NET-heavy. Exception: Node/NestJS
   * roles paired with Angular/React are accepted (Pedro is interested in
   * that full-stack profile) and skip the frontend penalties.
   */
  frontendFrameworkPatterns: [
    /\breact(?:\.?js)?\b/i,
    /\bangular(?:js)?\b/i,
    /\bvue(?:\.?js)?\b/i,
    /\bionic\b/i,
    /\bredux\b/i,
    /\bnext\.?js\b/i,
    /\bsvelte\b/i,
  ],
  /** Frontend side accepted when the backend stack is Node/NestJS. */
  nodeFrontendPatterns: [/\breact(?:\.?js)?\b/i, /\bangular(?:js)?\b/i],
  /**
   * Bonus for Node/NestJS roles paired with Angular/React. These full-stack
   * offers are explicitly interesting for Pedro; the bonus keeps their score
   * above the threshold without favoring them over .NET-only roles.
   */
  nodeFrontendBonus: 15,
  fullStackTitlePattern: /\bfull[\s-]?stack\b/i,
  frontendDescriptionPatterns: [
    /\breact(?:\.?js)?\b/i,
    /\bangular\b/i,
    /\bvue(?:\.?js)?\b/i,
    /\bionic\b/i,
    /\bredux\b/i,
    /\bnext\.?js\b/i,
    /\bsvelte\b/i,
    /\bpwa\b/i,
    /\bhtml5?\b/i,
    /\bcss3?\b/i,
    /\bfrontend\b/i,
    /\bfront-end\b/i,
    /\bfront\s+end\b/i,
  ],
  frontendTitlePenalty: 20,
  frontendDescriptionPenalty: 10,
  fullStackFrontendPenalty: 15,
  /**
   * Generic offers that list C#/Node among several languages (e.g. "Java,
   * Python or C#") without .NET/ASP.NET are discounted as ambiguous.
   */
  multiLanguagePatterns: [
    /\bjava\b/i,
    /\bpython\b/i,
    /\bruby\b/i,
    /\bphp\b/i,
    /\bkotlin\b/i,
    /\bscala\b/i,
    /\brust\b/i,
    /\bc\+\+\b/i,
  ],
  multiLanguagePenalty: 20,
  /**
   * Titles that are clearly other languages/platforms are filtered only when
   * the title does not also name the core .NET/C# stack (so ".NET + Java"
   * remains eligible).
   */
  otherLanguageTitlePatterns: [
    /\bjava\b/i,
    /\bpython\b/i,
    /\bruby\b/i,
    /\bphp\b/i,
    /\bmagento\b/i,
    /\bgolang\b/i,
    /\bkotlin\b/i,
    /\bswift\b/i,
    /\bscala\b/i,
    /\brust\b/i,
    /\bc\+\+\b/i,
  ],
  excludedTitlePatterns: [
    /\bjunior\b/i,
    /\bjr\.?\b/i,
    /\btrainee\b/i,
    /\bintern(?:ship)?\b/i,
    /\bpasant[ií]a\b/i,
    /\bpracticante\b/i,
    /\bios\s+developer\b/i,
    /\bandroid\s+developer\b/i,
    /\bflutter\b/i,
    /\bfrontend\b/i,
    /\bfront-end\b/i,
    /\bfront\s+end\b/i,
    /\bqa\b/i,
    /\btester\b/i,
    /\bdevops\b/i,
    /\bsre\b/i,
    /\bdba\b/i,
    // Focus mismatches seen in real emails: data/AI/CRM/other platforms,
    // code review, management or infrastructure roles that only mention
    // C#/.NET/Node in passing.
    /\b(?:data|analytics)\s+(?:engineer|platform|integration|scientist|architect)\b/i,
    /\b(?:ai|ml|machine\s+learning|llm|genai|generative\s+ai)\s+(?:software\s+)?(?:engineering|engineer|developer|scientist|architect)\b/i,
    /\bforward\s+deployed\b/i,
    /\bblockchain\b/i,
    /\bweb3\b/i,
    /\bdynamics\s*365\b/i,
    /\bdynamics\s*crm\b/i,
    /\bliferay\b/i,
    /\bcode\s+reviewer\b/i,
    /\bengineering\s+manager\b/i,
    /\bsystem\s+engineer\b/i,
    /\bstorage\s+engineer\b/i,
  ],
};

/**
 * Geographic policy (ADR-0003). Source of truth for where Pedro can work:
 * - Peru: remote anywhere in the country, hybrid only in Lima/Callao.
 * - Outside Peru: remote only, and only when the offer explicitly allows
 *   working from Peru/LATAM or is location-agnostic.
 * - On-site jobs are never accepted.
 *
 * Country lists are intentionally regex-based because portals expose country
 * names in Spanish, English and local languages (Sverige, Norge, Deutschland).
 */
export interface GeoPolicy {
  baseCountry: string;
  baseCity: string;
  peruLocationPatterns: RegExp[];
  limaPatterns: RegExp[];
  latamPatterns: RegExp[];
  globalOpenPatterns: RegExp[];
  globalLocationPatterns: RegExp[];
  targetCountryPatterns: RegExp[];
  foreignCountryPatterns: RegExp[];
  residencyRestrictionPatterns: RegExp[];
  relocationPatterns: RegExp[];
}

const PERU_LOCATION_PATTERNS: RegExp[] = [
  /\bper[uú]\b/i,
  /\bperuvian\b/i,
  /\blima\b/i,
  /\bcallao\b/i,
];

const LIMA_PATTERNS: RegExp[] = [
  /\blima\b/i,
  /\bcallao\b/i,
  /\bsan\s+isidro\b/i,
  /\bmiraflores\b/i,
  /\bsantiago\s+de\s+surco\b/i,
  /\bsurco\b/i,
  /\bla\s+molina\b/i,
  /\bsan\s+borja\b/i,
  /\bjes[uú]s\s+mar[ií]a\b/i,
  /\blince\b/i,
  /\bpueblo\s+libre\b/i,
  /\bmagdalena\b/i,
  /\bbarranco\b/i,
  /\bchorrillos\b/i,
  /\bsan\s+miguel\b/i,
  /\blos\s+olivos\b/i,
  /\bindependencia\b/i,
  /\bsanta\s+anita\b/i,
  /\bsurquillo\b/i,
];

const LATAM_PATTERNS: RegExp[] = [
  /\blatam\b/i,
  /\blatin\s*america\b/i,
  /\blatinoam[eé]rica\b/i,
  /\bam[eé]rica\s+latina\b/i,
  /\blateinamerika\b/i,
  /\blatinamerika\b/i,
  /\blatin-amerika\b/i,
  /\bsouth\s*america\b/i,
  /\bsudam[eé]rica\b/i,
  /\bamericas?\b/i,
  /\bcentral\s*america\b/i,
  /\bcentroam[eé]rica\b/i,
  /\bcaribbean\b/i,
  /\bcaribe\b/i,
];

/**
 * Only unambiguous "you can work from any country" phrases are accepted.
 * Bare "global", "international", "anywhere" or "remote in Europe" are NOT
 * global signals: those usually describe a company or a restricted region.
 */
const GLOBAL_OPEN_PATTERNS: RegExp[] = [
  /\bworldwide\b/i,
  /\bworld\s*-?\s*wide\b/i,
  /\bwork(?:ing)?\s+from\s+anywhere\b/i,
  /\bwork(?:ing)?\s+anywhere\b/i,
  /\banywhere\s+in\s+the\s+world\b/i,
  /\bremote\s+from\s+anywhere\b/i,
  /\bany\s+location\b/i,
  /\bany\s+country\b/i,
  /\blocation\s+agnostic\b/i,
  /\bno\s+location\s+restriction\b/i,
  /\b(?:remote|hiring|hire|work(?:ing)?)\s+globally\b/i,
  /\bglobally\s+(?:remote|distributed)\b/i,
  /\bglobal\s+remote\b/i,
  /\bdesde\s+cualquier\s+lugar\b/i,
  /\bdesde\s+qualquer\s+lugar\b/i,
  /\bweltweit\b/i,
  /\bmonde\s+entier\b/i,
];

const GLOBAL_LOCATION_PATTERNS: RegExp[] = [
  /^(?:remote\s*[-–—]?\s*)?(?:anywhere|worldwide|global)$/i,
];

const TARGET_COUNTRY_PATTERNS: RegExp[] = [
  // USA
  /\busa\b/i,
  /\bUS\b/,
  /\bu\.s\.a?\.?\b/i,
  /\bunited\s+states\b/i,
  /\bu\.s\.\s+based\b/i,
  // Canada
  /\bcanada\b/i,
  /\bcanad[aá]\b/i,
  // Germany
  /\bgermany\b/i,
  /\bdeutschland\b/i,
  /\balemania\b/i,
  // Sweden
  /\bsweden\b/i,
  /\bsverige\b/i,
  /\bsuecia\b/i,
  // France
  /\bfrance\b/i,
  /\bfrancia\b/i,
  // United Kingdom / Scotland
  /\bUK\b/,
  /\bU\.K\.\b/,
  /\bunited\s+kingdom\b/i,
  /\bgreat\s+britain\b/i,
  /\bengland\b/i,
  /\bscotland\b/i,
  /\bescocia\b/i,
  /\binglaterra\b/i,
  // Ireland
  /\bireland\b/i,
  /\birlanda\b/i,
  // Norway
  /\bnorway\b/i,
  /\bnorge\b/i,
  /\bnoruega\b/i,
  // Australia
  /\baustralia\b/i,
  // Malta
  /\bmalta\b/i,
  // Estonia
  /\bestonia\b/i,
  /\beesti\b/i,
  // Poland
  /\bpoland\b/i,
  /\bpolska\b/i,
  /\bpolonia\b/i,
  // Europe as a region
  /\bEurope\b/i,
  /\bEuropa\b/i,
  /\bEU\b/,
  /\bE\.U\.\b/,
  /\bEEA\b/,
  /\bSchengen\b/i,
  /\beuropean\s+union\b/i,
  // Rest of Europe
  /\baustria\b/i,
  /\b[aá]ustria\b/i,
  /\b[oö]sterreich\b|österreich/i,
  /\bbelgium\b/i,
  /\bb[eé]lgica\b/i,
  /\bbelgi[eë]/i,
  /\bbelgique\b/i,
  /\bbelgien\b/i,
  /\bbulgaria\b/i,
  /\bcroatia\b/i,
  /\bcyprus\b/i,
  /\bchipre\b/i,
  /\bczech(?:ia)?\b/i,
  /\bchequia\b/i,
  /\bdenmark\b/i,
  /\bdinamarca\b/i,
  /\bdanmark\b/i,
  /\bfinland\b/i,
  /\bfinlandia\b/i,
  /\bgreece\b/i,
  /\bgrecia\b/i,
  /\bhungary\b/i,
  /\bhungr[ií]a\b/i,
  /\bmagyarorsz[aá]g\b/i,
  /\biceland\b/i,
  /\bislandia\b/i,
  /\bitaly\b/i,
  /\bitalia\b/i,
  /\blatvia\b/i,
  /\bliechtenstein\b/i,
  /\blithuania\b/i,
  /\bluxembourg\b/i,
  /\bnetherlands\b/i,
  /\bholland\b/i,
  /\bholanda\b/i,
  /\bnederland\b/i,
  /\bpa[ií]ses\s+bajos\b/i,
  /\bportugal\b/i,
  /\bromania\b/i,
  /\bruman[ií]a\b/i,
  /\bslovakia\b/i,
  /\beslovaquia\b/i,
  /\bslovenia\b/i,
  /\beslovenia\b/i,
  /\bspain\b/i,
  /\bespa[nñ]a\b/i,
  /\bswitzerland\b/i,
  /\bsuiza\b/i,
  /\bschweiz\b/i,
  /\bsuisse\b/i,
  /\bsvizzera\b/i,
  /\bsvizra\b/i,
  /\bukraine\b/i,
  /\bucrania\b/i,
  /\bserbia\b/i,
  /\bsrbija\b/i,
  /\bbosnia\b/i,
  /\balbania\b/i,
  /\bmontenegro\b/i,
  /\bnorth\s+macedonia\b/i,
  /\bmoldova\b/i,
  /\bbelarus\b/i,
  /\brussia\b/i,
  /\brusia\b/i,
];

const NON_TARGET_COUNTRY_PATTERNS: RegExp[] = [
  /\bbrazil\b/i,
  /\bbrasil\b/i,
  /\bmexico\b/i,
  /\bm[eé]xico\b/i,
  /\bcolombia\b/i,
  /\bargentina\b/i,
  /\bchile\b/i,
  /\bindia\b/i,
  /\bchina\b/i,
  /\bjapan\b/i,
  /\bsingapore\b/i,
  /\bsouth\s+africa\b/i,
  /\bnew\s+zealand\b/i,
  /\buae\b/i,
  /\bdubai\b/i,
  /\bisrael\b/i,
  /\bturkey\b/i,
  /\bt[uü]rkiye\b/i,
  /\begypt\b/i,
  /\bnigeria\b/i,
  /\bkenya\b/i,
  /\bmorocco\b/i,
  /\bphilippines\b/i,
  /\bindonesia\b/i,
  /\bvietnam\b/i,
  /\bthailand\b/i,
  /\bmalaysia\b/i,
  /\bpakistan\b/i,
  /\bbangladesh\b/i,
];

const RESIDENCY_RESTRICTION_PATTERNS: RegExp[] = [
  /\b(?:must|need(?:s)?\s+to|required\s+to|have\s+to)\s+(?:be\s+)?(?:reside|live|be\s+based|be\s+located|work)\s+(?:in|from)\b/i,
  /\bonly\s+(?:open\s+to\s+)?(?:candidates?|applicants?|residents?|people|professionals?)\s+(?:who\s+are\s+)?(?:based|located|residing|living)\s+in\b/i,
  /\b(?:open|available|exclusively)\s+only\s+(?:to|for)\b/i,
  /\bonly\s+(?:to|for)\s+(?:candidates?|applicants?|residents?)\b/i,
  /\bauthori[sz]ed\s+to\s+work\s+in\b/i,
  /\b(?:eligible|able)\s+to\s+work\s+in\b/i,
  /\b(?:legal\s+)?right\s+to\s+work\s+in\b/i,
  /\bwork\s+authori[sz]ation\s+(?:in|for)\b/i,
  /\b(?:work|employment)\s+(?:permit|authorization|visa)\s+(?:is\s+)?(?:required|mandatory)\b/i,
  /\bmust\s+(?:have|hold)\s+(?:a\s+)?(?:valid\s+)?(?:work|employment)\s+(?:permit|visa|authorization)\b/i,
  /\bremote\s+(?:within|inside|in)\b/i,
  /\b(?:US|U\.S\.|Canada|Canadian|EU|Europe|European|UK|German|Germany|French|France|Swedish|Sweden|Norwegian|Norway|Polish|Poland|Irish|Ireland|Australian|Australia|Estonian|Estonia|Maltese|Malta|Serbian|Serbia|Swiss|Switzerland|Austrian|Austria|Belgian|Belgium|Hungarian|Hungary|Danish|Denmark|Dutch|Netherlands)\s+only\b/i,
  /\b(?:US|U\.S\.|Canada|EU|Europe|UK|Germany|France|Sweden|Norway|Poland|Ireland|Australia|Estonia|Malta|Serbia|Switzerland|Austria|Belgium|Hungary|Denmark|Netherlands)[\s-]+based\b/i,
  /\b(?:citizens?|residents?|nationals?)\s+of\s+(?:the\s+)?(?:US|USA|United\s+States|Canada|EU|Europe|UK|Germany|France|Sweden|Norway|Poland|Ireland|Australia|Estonia|Malta|Serbia|Switzerland|Austria|Belgium|Hungary|Denmark|Netherlands)\b/i,
  /\bmust\s+be\s+(?:a\s+)?(?:US|EU|UK|Canadian|German|French|Swedish|Norwegian|Polish|Irish|Australian|Estonian|Maltese|Serbian|Swiss|Austrian|Belgian|Hungarian|Danish|Dutch)\s+(?:citizen|resident|national)\b/i,
];

const RELOCATION_PATTERNS: RegExp[] = [
  /\brelocation\s+(?:is\s+)?(?:required|mandatory|needed)\b/i,
  /\bmust\s+relocate\b/i,
  /\brelocation\s+to\s+(?:the\s+)?(?:US|USA|United\s+States|Canada|EU|Europe|UK|Germany|France|Sweden|Norway|Poland|Ireland|Australia|Estonia|Malta)\b/i,
];

export const GEO_POLICY: GeoPolicy = {
  baseCountry: 'Perú',
  baseCity: 'Lima',
  peruLocationPatterns: PERU_LOCATION_PATTERNS,
  limaPatterns: LIMA_PATTERNS,
  latamPatterns: LATAM_PATTERNS,
  globalOpenPatterns: GLOBAL_OPEN_PATTERNS,
  globalLocationPatterns: GLOBAL_LOCATION_PATTERNS,
  targetCountryPatterns: TARGET_COUNTRY_PATTERNS,
  foreignCountryPatterns: [
    ...TARGET_COUNTRY_PATTERNS,
    ...NON_TARGET_COUNTRY_PATTERNS,
  ],
  residencyRestrictionPatterns: RESIDENCY_RESTRICTION_PATTERNS,
  relocationPatterns: RELOCATION_PATTERNS,
};

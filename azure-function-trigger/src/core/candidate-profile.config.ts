export interface WeightedKeyword {
  label: string;
  patterns: RegExp[];
  weight: number;
}

/**
 * Technical profile derived from Pedro Avila's CV and project specification:
 * - 10+ years backend developer, Microsoft & .NET ecosystem specialist
 * - C#, .NET Core / .NET 6+, .NET Framework, ASP.NET Web API / MVC, Microservices
 * - Azure (Functions, App Service, API Management, Table Storage, Blob Storage, Azure SQL)
 * - Secondary stack: NestJS, Node.js, TypeScript, Express/Fastify
 * - Databases: SQL Server, Oracle, MySQL
 * - Remote LATAM / Peru / USA, English B2
 */
export const CANDIDATE_PROFILE = {
  searchQueries: [
    'C# .NET backend remote',
    'Senior .NET Azure developer',
    'NestJS Node.js Azure backend',
    'Node.js backend remote',
    'NestJS backend remote LATAM',
  ],
  coreKeywords: [
    { label: 'C#', patterns: [/\bc#(?!\w)/i, /\bcsharp\b/i], weight: 22 },
    {
      label: '.NET',
      patterns: [
        /(?:^|[\s(/,])\.net(?:\s*(?:core|framework|\d+))?/i,
        /\bdotnet\b/i,
      ],
      weight: 22,
    },
    {
      label: '.NET Framework',
      patterns: [/\.net\s*framework/i],
      weight: 10,
    },
    {
      label: 'ASP.NET / Web API',
      patterns: [/\basp\.net\b/i, /\bweb\s*api\b/i, /\brest(?:ful)?\s*api/i],
      weight: 12,
    },
    {
      label: 'Microservices',
      patterns: [/\bmicroservices?\b/i, /\bmicroservicios?\b/i],
      weight: 12,
    },
  ] satisfies WeightedKeyword[],
  cloudKeywords: [
    { label: 'Azure', patterns: [/\bazure\b/i], weight: 14 },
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
  ] satisfies WeightedKeyword[],
  secondaryAndDataKeywords: [
    { label: 'NestJS', patterns: [/\bnestjs\b/i, /\bnest\.js\b/i], weight: 16 },
    { label: 'Node.js', patterns: [/\bnode\.?js\b/i], weight: 12 },
    { label: 'TypeScript', patterns: [/\btypescript\b/i], weight: 8 },
    {
      label: 'Express / Fastify / Koa',
      patterns: [/\bexpress(?:\.js)?\b/i, /\bfastify\b/i, /\bkoa\b/i],
      weight: 6,
    },
    {
      label: 'SQL Server',
      patterns: [/\bsql\s*server\b/i, /\bmssql\b/i, /\bt-sql\b/i],
      weight: 9,
    },
    { label: 'MySQL', patterns: [/\bmysql\b/i], weight: 7 },
    { label: 'Oracle', patterns: [/\boracle\b/i, /\bpl\/sql\b/i], weight: 7 },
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
    {
      label: 'Backend Architecture',
      patterns: [
        /\bbackend\b/i,
        /\bclean\s*architecture\b/i,
        /\brepository\s*pattern\b/i,
        /\bn-tier\b/i,
      ],
      weight: 10,
    },
    { label: 'Docker', patterns: [/\bdocker\b/i], weight: 4 },
  ] satisfies WeightedKeyword[],
  seniorityAndDomainKeywords: [
    {
      label: 'Senior / Lead',
      patterns: [
        /\bsenior\b/i,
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
      weight: 6,
    },
  ] satisfies WeightedKeyword[],
  preferredLocations: [
    /\bremote\b/i,
    /\bremoto\b/i,
    /\blatam\b/i,
    /\blatin\s*america\b/i,
    /\bsouth\s*america\b/i,
    /\bperu\b/i,
    /\bperú\b/i,
    /\busa\b/i,
    /\bunited\s*states\b/i,
    /\bamericas\b/i,
    /\bworldwide\b/i,
    /\banywhere\b/i,
    /\bglobal\b/i,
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
  ],
  disallowedLocationPatterns: [
    /\bon-?site\s+only\b/i,
    /\b100%\s+presencial\b/i,
    /\bus\s+citizens?\s+only\b/i,
    /\bsecurity\s+clearance\b/i,
    /\beu\s+only\b/i,
    /\beurope\s+only\b/i,
    /\buk\s+only\b/i,
    /\bcanada\s+only\b/i,
  ],
};

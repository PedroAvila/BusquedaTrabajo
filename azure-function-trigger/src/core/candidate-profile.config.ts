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
  mustHaveKeywords: [
    {
      label: 'C#',
      patterns: [/\bc#(?!\w)/i, /\bcsharp\b/i, /\bc\s*sharp\b/i],
      weight: 22,
      required: true,
    },
    {
      label: '.NET',
      patterns: [
        /(?:^|[\s(/,])\.net(?:\s*(?:core|framework|\d+))?/i,
        /\bdotnet\b/i,
        /\bnet\s*(?:core|framework)\b/i,
      ],
      weight: 22,
      required: true,
    },
    {
      label: 'ASP.NET / Web API',
      patterns: [
        /\basp\.net\b/i,
        /\basp\s*net\b/i,
        /\bweb\s*api\b/i,
        /\bwebapi\b/i,
      ],
      weight: 10,
      required: true,
    },
    {
      label: 'NestJS',
      patterns: [/\bnest\s*\.?\s*js\b/i, /\bnestjs\b/i],
      weight: 18,
      required: true,
    },
    {
      label: 'Node.js',
      patterns: [/\bnode\s*\.?\s*js\b/i, /\bnodejs\b/i],
      weight: 14,
      required: true,
    },
    {
      label: 'Node (solo)',
      // Matches "Node" but not "Node.js"/"NodeJS", which are scored above.
      patterns: [/\bnode\b(?!\s*\.?\s*js\b)/i],
      weight: 14,
      required: true,
    },
    {
      label: 'TypeScript',
      patterns: [/\btypescript\b/i],
      weight: 10,
      required: true,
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
      weight: 8,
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
      weight: 8,
    },
    { label: 'Docker', patterns: [/\bdocker\b/i], weight: 6 },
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
    { label: 'MySQL', patterns: [/\bmysql\b/i], weight: 7 },
    { label: 'Oracle', patterns: [/\boracle\b/i, /\bpl\/sql\b/i], weight: 7 },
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
  /**
   * Portal cards (especially LinkedIn's guest search) often have no
   * description. A stack keyword in the job title is the strongest available
   * signal, so it receives an explicit bonus on top of the keyword weight.
   */
  titleStackBonus: 25,
  titleRolePattern:
    /\b(?:developer|engineer|desarrollador(?:a)?|programador(?:a)?)\b/i,
  titleRoleBonus: 8,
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
    /\bfrontend\b/i,
    /\bfront-end\b/i,
    /\bfront\s+end\b/i,
    /\bqa\b/i,
    /\btester\b/i,
    /\bdevops\b/i,
    /\bsre\b/i,
    /\bdba\b/i,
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

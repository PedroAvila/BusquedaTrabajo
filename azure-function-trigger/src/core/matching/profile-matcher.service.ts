import { AppConfig } from '../config';
import { CANDIDATE_PROFILE } from '../candidate-profile.config';
import { createLogger } from '../logger';
import {
  GeoDecision,
  GeoEligibilityService,
  GeoScope,
} from './geo-eligibility.service';
import { NormalizedJob } from './job-normalizer.service';

export interface ScoredJob {
  normalized: NormalizedJob;
  score: number;
  matchedSkills: string[];
  isLocationOk: boolean;
  geo: GeoDecision;
}

const GEO_PRIORITY: Record<GeoScope, number> = {
  'peru-hybrid': 0,
  'latam-remote': 1,
  'latam-expanded-remote': 2,
  'international-remote': 3,
  unverified: 4,
  ineligible: 5,
};

export class ProfileMatcherService {
  private readonly geo: GeoEligibilityService;
  private readonly logger = createLogger(ProfileMatcherService.name);

  constructor(
    private readonly config: Pick<
      AppConfig,
      'minMatchScore' | 'allowUnverifiedForeignRemote'
    >,
  ) {
    this.geo = new GeoEligibilityService(
      Boolean(config.allowUnverifiedForeignRemote),
    );
  }

  private matchesAny(patterns: RegExp[], text: string): boolean {
    return patterns.some((pattern) => pattern.test(text));
  }

  private jobText(job: NormalizedJob): string {
    return `${job.raw.title} ${job.raw.tags.join(' ')} ${job.cleanDescription}`;
  }

  private descriptionText(job: NormalizedJob): string {
    return `${job.raw.tags.join(' ')} ${job.cleanDescription}`;
  }

  private hasCoreStack(text: string): boolean {
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        kw.stack === 'core' &&
        kw.patterns.some((pattern) => pattern.test(text)),
    );
  }

  private hasSecondaryStack(text: string): boolean {
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        kw.stack === 'secondary' &&
        kw.patterns.some((pattern) => pattern.test(text)),
    );
  }

  private hasDotNetSignal(text: string): boolean {
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        (kw.label === '.NET' || kw.label === 'ASP.NET') &&
        kw.patterns.some((pattern) => pattern.test(text)),
    );
  }

  private hasNodeBackend(text: string): boolean {
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        (kw.label === 'NestJS' || kw.label === 'Node.js') &&
        kw.patterns.some((pattern) => pattern.test(text)),
    );
  }

  /**
   * Node/NestJS roles paired with Angular or React are explicitly wanted.
   * They are exempt from frontend exclusions/penalties, but must not be
   * .NET/C#-titled hybrids (those stay rejected as frontend-heavy).
   */
  private isNodeFrontendRole(job: NormalizedJob): boolean {
    const title = job.raw.title;
    if (this.hasCoreStack(title)) {
      return false;
    }

    const titleHasNode = this.hasNodeBackend(title);
    const titleHasFrontend = this.matchesAny(
      CANDIDATE_PROFILE.nodeFrontendPatterns,
      title,
    );

    if (titleHasFrontend) {
      return titleHasNode;
    }

    return (
      CANDIDATE_PROFILE.fullStackTitlePattern.test(title) &&
      this.hasNodeBackend(this.jobText(job)) &&
      this.matchesAny(
        CANDIDATE_PROFILE.nodeFrontendPatterns,
        this.descriptionText(job),
      )
    );
  }

  /**
   * Returns true if the job title (or a full-stack description) contains any
   * hard exclusion: wrong seniority, wrong focus, frontend-heavy hybrids or
   * another language/platform as the main title.
   */
  private isExcluded(job: NormalizedJob): boolean {
    const title = job.raw.title;

    if (this.matchesAny(CANDIDATE_PROFILE.excludedTitlePatterns, title)) {
      return true;
    }

    const nodeFrontendRole = this.isNodeFrontendRole(job);

    // Frontend frameworks in the title mean a frontend-heavy hybrid, even if
    // .NET/C# also appears in the title. Node/NestJS + Angular/React is the
    // explicit exception.
    if (
      !nodeFrontendRole &&
      this.matchesAny(CANDIDATE_PROFILE.frontendFrameworkPatterns, title)
    ) {
      return true;
    }

    // A title for Java/Python/PHP/Magento/etc. is rejected unless the title
    // also names the core Microsoft stack (".NET + Java" remains eligible).
    if (
      !this.hasCoreStack(title) &&
      this.matchesAny(CANDIDATE_PROFILE.otherLanguageTitlePatterns, title)
    ) {
      return true;
    }

    // Full-stack titled roles with a frontend framework in the description
    // are frontend-heavy hybrids, even when the backend stack is .NET/C#.
    // Node/NestJS + Angular/React is the explicit exception.
    if (
      !nodeFrontendRole &&
      CANDIDATE_PROFILE.fullStackTitlePattern.test(title) &&
      this.matchesAny(
        CANDIDATE_PROFILE.frontendFrameworkPatterns,
        this.descriptionText(job),
      )
    ) {
      return true;
    }

    return false;
  }

  /**
   * The profile requires at least one real stack keyword. Bonuses such as
   * Azure, SQL Server or Docker alone must not let an infra/DBA role through.
   * TypeScript is a secondary signal and does not open the gate by itself.
   */
  private hasRequiredStack(job: NormalizedJob): boolean {
    const haystack = this.jobText(job);
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        kw.required && kw.patterns.some((pattern) => pattern.test(haystack)),
    );
  }

  score(job: NormalizedJob): ScoredJob {
    const title = job.raw.title;
    const description = this.descriptionText(job);
    const haystack = this.jobText(job);
    const matchedSkills: string[] = [];
    let total = 0;

    const allKeywordGroups = [
      CANDIDATE_PROFILE.mustHaveKeywords,
      CANDIDATE_PROFILE.bonusKeywords,
      CANDIDATE_PROFILE.contextKeywords,
    ];

    for (const group of allKeywordGroups) {
      for (const kw of group) {
        if (kw.patterns.some((pattern) => pattern.test(haystack))) {
          total += kw.weight;
          matchedSkills.push(kw.label);
        }
      }
    }

    const hasCore = this.hasCoreStack(haystack);
    const hasSecondary = this.hasSecondaryStack(haystack);
    const titleHasSecondary = this.hasSecondaryStack(title);
    const titleHasBackend = CANDIDATE_PROFILE.backendTitlePattern.test(title);
    const nodeFrontendRole = this.isNodeFrontendRole(job);

    if (hasCore) {
      total += CANDIDATE_PROFILE.coreStackBonus;
    }

    // Portal cards without a description rely on their title. This bonus is
    // applied once, not per matching keyword, and favors the core .NET stack.
    if (this.hasCoreStack(title)) {
      total += CANDIDATE_PROFILE.titleCoreStackBonus;
    } else if (titleHasSecondary) {
      total += CANDIDATE_PROFILE.titleSecondaryStackBonus;
    }
    if (CANDIDATE_PROFILE.titleRolePattern.test(title)) {
      total += CANDIDATE_PROFILE.titleRoleBonus;
    }
    if (nodeFrontendRole) {
      total += CANDIDATE_PROFILE.nodeFrontendBonus;
    }

    // Cap positive points first so penalties are visible even on rich .NET
    // offers that would otherwise saturate the 100-point scale.
    let score = Math.min(total, 100);

    if (
      hasSecondary &&
      !hasCore &&
      !titleHasSecondary &&
      !titleHasBackend &&
      !nodeFrontendRole
    ) {
      score -= CANDIDATE_PROFILE.secondaryStackPenalty;
    }

    if (
      !nodeFrontendRole &&
      this.matchesAny(CANDIDATE_PROFILE.frontendFrameworkPatterns, title)
    ) {
      score -= CANDIDATE_PROFILE.frontendTitlePenalty;
    }
    const hasFrontendDescription = this.matchesAny(
      CANDIDATE_PROFILE.frontendDescriptionPatterns,
      description,
    );
    if (!nodeFrontendRole && hasFrontendDescription) {
      score -= CANDIDATE_PROFILE.frontendDescriptionPenalty;
    }
    if (
      !nodeFrontendRole &&
      CANDIDATE_PROFILE.fullStackTitlePattern.test(title) &&
      hasFrontendDescription
    ) {
      score -= CANDIDATE_PROFILE.fullStackFrontendPenalty;
    }

    // Generic offers listing C#/Node among several languages without a
    // .NET/ASP.NET signal (e.g. "Java, Python or C#") are ambiguous.
    if (!this.hasDotNetSignal(haystack)) {
      const otherLanguageCount = CANDIDATE_PROFILE.multiLanguagePatterns.filter(
        (pattern) => pattern.test(haystack),
      ).length;
      if (otherLanguageCount >= 2) {
        score -= CANDIDATE_PROFILE.multiLanguagePenalty;
      }
    }

    const cappedScore = Math.max(0, Math.min(score, 100));
    const geo = this.geo.decide(job);

    return {
      normalized: job,
      score: cappedScore,
      matchedSkills,
      isLocationOk: geo.eligible,
      geo,
    };
  }

  filter(jobs: NormalizedJob[]): ScoredJob[] {
    const minScore = this.config.minMatchScore;

    const candidates = jobs
      .filter((j) => !this.isExcluded(j))
      .filter((j) => this.hasRequiredStack(j))
      .map((j) => this.score(j));

    const rejected = candidates.filter((s) => !s.geo.eligible);
    if (rejected.length > 0) {
      this.logger.log(
        `${rejected.length} ofertas descartadas por geografía (ADR-0003).`,
      );
      for (const job of rejected.slice(0, 20)) {
        this.logger.log(
          `Geo descartada: "${job.normalized.raw.title}" @ ${job.normalized.raw.company} — ${job.geo.reason}`,
        );
      }
      if (rejected.length > 20) {
        this.logger.log(`... y ${rejected.length - 20} más.`);
      }
    }

    return candidates
      .filter((s) => s.geo.eligible && s.score >= minScore)
      .sort(
        (a, b) =>
          b.score - a.score ||
          GEO_PRIORITY[a.geo.scope] - GEO_PRIORITY[b.geo.scope],
      );
  }
}

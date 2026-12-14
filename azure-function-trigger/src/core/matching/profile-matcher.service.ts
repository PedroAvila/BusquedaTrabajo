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

  /**
   * Returns true if the job title contains any hard exclusion.
   */
  private isExcluded(title: string): boolean {
    return CANDIDATE_PROFILE.excludedTitlePatterns.some((pattern) =>
      pattern.test(title),
    );
  }

  private jobText(job: NormalizedJob): string {
    return `${job.raw.title} ${job.raw.tags.join(' ')} ${job.cleanDescription}`;
  }

  /**
   * The profile requires at least one real stack keyword. Bonuses such as
   * Azure, SQL Server or Docker alone must not let an infra/DBA role through.
   */
  private hasRequiredStack(job: NormalizedJob): boolean {
    const haystack = this.jobText(job);
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) =>
        kw.required && kw.patterns.some((pattern) => pattern.test(haystack)),
    );
  }

  private titleHasStack(title: string): boolean {
    return CANDIDATE_PROFILE.mustHaveKeywords.some(
      (kw) => kw.required && kw.patterns.some((pattern) => pattern.test(title)),
    );
  }

  score(job: NormalizedJob): ScoredJob {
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
        if (kw.patterns.some((p) => p.test(haystack))) {
          total += kw.weight;
          matchedSkills.push(kw.label);
        }
      }
    }

    // Portal cards without a description rely on their title. This bonus is
    // applied once, not per matching keyword.
    if (this.titleHasStack(job.raw.title)) {
      total += CANDIDATE_PROFILE.titleStackBonus;
    }
    if (CANDIDATE_PROFILE.titleRolePattern.test(job.raw.title)) {
      total += CANDIDATE_PROFILE.titleRoleBonus;
    }

    // Cap at 100
    const cappedScore = Math.min(total, 100);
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
      .filter((j) => !this.isExcluded(j.raw.title))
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

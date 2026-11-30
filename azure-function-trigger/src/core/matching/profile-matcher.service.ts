import { AppConfig } from '../config';
import { CANDIDATE_PROFILE } from '../candidate-profile.config';
import { NormalizedJob } from './job-normalizer.service';

export interface ScoredJob {
  normalized: NormalizedJob;
  score: number;
  matchedSkills: string[];
  isLocationOk: boolean;
}

export class ProfileMatcherService {
  constructor(private readonly config: Pick<AppConfig, 'minMatchScore'>) {}

  /**
   * Returns true if the job title or description contains any hard exclusion.
   */
  private isExcluded(title: string, description: string): boolean {
    const haystack = `${title} ${description}`;
    for (const pattern of CANDIDATE_PROFILE.excludedTitlePatterns) {
      if (pattern.test(title)) return true;
    }
    for (const pattern of CANDIDATE_PROFILE.disallowedLocationPatterns) {
      if (pattern.test(haystack)) return true;
    }
    return false;
  }

  private isLocationOk(job: NormalizedJob): boolean {
    const haystack = `${job.raw.location} ${job.raw.remoteType} ${job.cleanDescription}`;
    return (
      job.raw.remoteType === 'remote' ||
      CANDIDATE_PROFILE.preferredLocations.some((p) => p.test(haystack))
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

    return {
      normalized: job,
      score: cappedScore,
      matchedSkills,
      isLocationOk: this.isLocationOk(job),
    };
  }

  filter(jobs: NormalizedJob[]): ScoredJob[] {
    const minScore = this.config.minMatchScore;

    return jobs
      .filter((j) => !this.isExcluded(j.raw.title, j.cleanDescription))
      .filter((j) => this.hasRequiredStack(j))
      .map((j) => this.score(j))
      .filter((s) => s.isLocationOk && s.score >= minScore)
      .sort((a, b) => b.score - a.score);
  }
}

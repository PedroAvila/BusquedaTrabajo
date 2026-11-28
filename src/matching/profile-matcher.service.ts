import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CANDIDATE_PROFILE } from '../config/candidate-profile.config';
import { NormalizedJob } from './job-normalizer.service';

export interface ScoredJob {
  normalized: NormalizedJob;
  score: number;
  matchedSkills: string[];
  isLocationOk: boolean;
}

@Injectable()
export class ProfileMatcherService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Returns true if the job title or description contains any hard exclusion.
   */
  private isExcluded(title: string, description: string): boolean {
    const haystack = `${title} ${description}`.toLowerCase();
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

  score(job: NormalizedJob): ScoredJob {
    const haystack = `${job.raw.title} ${job.raw.tags.join(' ')} ${job.cleanDescription}`;
    const matchedSkills: string[] = [];
    let total = 0;

    const allKeywordGroups = [
      CANDIDATE_PROFILE.coreKeywords,
      CANDIDATE_PROFILE.cloudKeywords,
      CANDIDATE_PROFILE.secondaryAndDataKeywords,
      CANDIDATE_PROFILE.seniorityAndDomainKeywords,
    ];

    for (const group of allKeywordGroups) {
      for (const kw of group) {
        if (kw.patterns.some((p) => p.test(haystack))) {
          total += kw.weight;
          matchedSkills.push(kw.label);
        }
      }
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
    const minScore = this.configService.get<number>('MIN_MATCH_SCORE', 45);

    return jobs
      .filter((j) => !this.isExcluded(j.raw.title, j.cleanDescription))
      .map((j) => this.score(j))
      .filter((s) => s.isLocationOk && s.score >= minScore)
      .sort((a, b) => b.score - a.score);
  }
}

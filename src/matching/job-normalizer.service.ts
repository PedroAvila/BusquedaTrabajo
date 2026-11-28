import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { RawJobOffer } from '../providers/job-provider.interface';
import { createHash } from 'crypto';

export interface NormalizedJob {
  fingerprint: string;
  raw: RawJobOffer;
  summarySnippet: string;
  cleanDescription: string;
}

@Injectable()
export class JobNormalizerService {
  /**
   * Strips HTML tags and returns readable plain text, truncated to maxChars.
   */
  stripHtml(html: string, maxChars = 2000): string {
    if (!html) return '';
    const $ = cheerio.load(html);
    return $('body').text().replace(/\s+/g, ' ').trim().slice(0, maxChars);
  }

  /**
   * Removes UTM and tracking params from URLs so the same job
   * from two portals gets the same canonical URL fingerprint.
   */
  canonicalUrl(rawUrl: string): string {
    try {
      const url = new URL(rawUrl);
      ['utm_source', 'utm_medium', 'utm_campaign', 'ref', 'track', 'sid'].forEach(
        (p) => url.searchParams.delete(p),
      );
      return url.toString();
    } catch {
      return rawUrl;
    }
  }

  /**
   * Stable fingerprint: SHA-256 of "source:externalId".
   * Falls back to hash of "title:company" for portals that lack a stable id.
   */
  fingerprint(job: RawJobOffer): string {
    const base =
      job.externalId && job.externalId !== job.url
        ? `${job.source}::${job.externalId}`
        : `${job.title.toLowerCase()}::${job.company.toLowerCase()}`;
    return createHash('sha256').update(base).digest('hex').slice(0, 48);
  }

  normalize(jobs: RawJobOffer[]): NormalizedJob[] {
    const seen = new Set<string>();
    const result: NormalizedJob[] = [];

    for (const job of jobs) {
      const fp = this.fingerprint(job);
      if (seen.has(fp)) continue;
      seen.add(fp);

      const cleanDescription = this.stripHtml(job.description, 3000);
      const summarySnippet = cleanDescription.slice(0, 500);

      result.push({
        fingerprint: fp,
        raw: { ...job, url: this.canonicalUrl(job.url) },
        summarySnippet,
        cleanDescription,
      });
    }
    return result;
  }
}

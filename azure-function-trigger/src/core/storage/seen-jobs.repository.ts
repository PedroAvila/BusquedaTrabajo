export interface SeenJobsRepository {
  /**
   * Returns only the jobs whose fingerprint has NOT been seen before.
   */
  filterUnseen(fingerprints: string[]): Promise<string[]>;

  /**
   * Marks the given fingerprints as seen so they won't be re-sent.
   */
  markAsSeen(
    entries: Array<{
      fingerprint: string;
      title: string;
      company: string;
      source: string;
      url: string;
    }>,
  ): Promise<void>;
}

export const SEEN_JOBS_REPOSITORY = Symbol('SEEN_JOBS_REPOSITORY');

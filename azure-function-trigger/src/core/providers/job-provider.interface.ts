export type RemoteType = 'remote' | 'hybrid' | 'onsite' | 'unknown';

/**
 * Optional market scope for sources that deliberately target a different
 * geography than the default candidate policy (ADR-0003). It is set by the
 * provider, never inferred by the matcher, so existing sources are unaffected.
 */
export type JobSourceScope = 'greenhouse-latam';

export interface RawJobOffer {
  externalId: string;
  source: string;
  title: string;
  company: string;
  companyUrl?: string;
  location: string;
  remoteType: RemoteType;
  url: string;
  applyUrl?: string;
  description: string;
  tags: string[];
  publishedAt?: Date;
  salary?: string;
  recruiterName?: string;
  contactEmail?: string;
  sourceScope?: JobSourceScope;
}

export interface ProviderFetchResult {
  source: string;
  status: 'ok' | 'blocked' | 'error' | 'skipped';
  jobs: RawJobOffer[];
  message?: string;
}

export interface JobProvider {
  readonly name: string;
  isEnabled(): boolean;
  fetchJobs(): Promise<ProviderFetchResult>;
}

export const JOB_PROVIDERS = Symbol('JOB_PROVIDERS');

import { DEFAULT_GREENHOUSE_BOARDS } from './search-queries.config';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
}

export interface AppConfig {
  minMatchScore: number;
  maxJobsInEmail: number;
  sendEmailWhenEmpty: boolean;
  requestTimeoutMs: number;
  enableDirectScrapers: boolean;
  enableBumeran: boolean;
  enableGreenhouse: boolean;
  /** Greenhouse board tokens (one company per token). */
  greenhouseBoards: string[];
  /**
   * When false (default), a remote job located in a target country is only
   * accepted if the offer explicitly says it is open to Peru/LATAM/worldwide.
   * See ADR-0003.
   */
  allowUnverifiedForeignRemote: boolean;
  jsearchApiKey: string;
  adzunaAppId: string;
  adzunaAppKey: string;
  azureStorageConnectionString: string;
  azureTableName: string;
  localSeenJobsPath: string;
  dryRun: boolean;
  dryRunOutputPath: string;
  smtp: SmtpConfig;
}

type Env = Record<string, string | undefined>;

function readString(env: Env, key: string, fallback: string): string {
  const value = env[key];
  return value === undefined || value.trim() === '' ? fallback : value;
}

function readNumber(env: Env, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function readBoolean(env: Env, key: string, fallback: boolean): boolean {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  return ['true', '1', 'yes', 'y', 'on'].includes(raw.trim().toLowerCase());
}

function readList(
  env: Env,
  key: string,
  fallback: readonly string[],
): string[] {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return [...fallback];

  const values = raw
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0);

  return values.length > 0 ? [...new Set(values)] : [...fallback];
}

/**
 * Reads configuration from Azure Function App Settings / local.settings.json.
 * All values are strings in Azure, so numbers and booleans are parsed here.
 */
export function loadConfig(env: Env = process.env): AppConfig {
  const smtpUser = readString(env, 'SMTP_USER', '');
  const mailFrom = readString(
    env,
    'MAIL_FROM',
    smtpUser ? `Job Search Bot <${smtpUser}>` : '',
  );
  const mailTo = readString(env, 'MAIL_TO', smtpUser);

  return {
    minMatchScore: readNumber(env, 'MIN_MATCH_SCORE', 45),
    maxJobsInEmail: readNumber(env, 'MAX_JOBS_IN_EMAIL', 25),
    sendEmailWhenEmpty: readBoolean(env, 'SEND_EMAIL_WHEN_EMPTY', false),
    requestTimeoutMs: readNumber(env, 'REQUEST_TIMEOUT_MS', 15000),
    enableDirectScrapers: readBoolean(env, 'ENABLE_DIRECT_SCRAPERS', false),
    enableBumeran: readBoolean(env, 'ENABLE_BUMERAN', true),
    enableGreenhouse: readBoolean(env, 'ENABLE_GREENHOUSE', true),
    greenhouseBoards: readList(
      env,
      'GREENHOUSE_BOARDS',
      DEFAULT_GREENHOUSE_BOARDS,
    ),
    allowUnverifiedForeignRemote: readBoolean(
      env,
      'ALLOW_UNVERIFIED_FOREIGN_REMOTE',
      false,
    ),
    jsearchApiKey: readString(env, 'JSEARCH_API_KEY', ''),
    adzunaAppId: readString(env, 'ADZUNA_APP_ID', ''),
    adzunaAppKey: readString(env, 'ADZUNA_APP_KEY', ''),
    azureStorageConnectionString: readString(
      env,
      'AZURE_STORAGE_CONNECTION_STRING',
      '',
    ),
    azureTableName: readString(env, 'AZURE_TABLE_NAME', 'SeenJobOffers'),
    localSeenJobsPath: readString(
      env,
      'LOCAL_SEEN_JOBS_PATH',
      'data/seen-jobs.json',
    ),
    dryRun: readBoolean(env, 'DRY_RUN', true),
    dryRunOutputPath: readString(
      env,
      'DRY_RUN_OUTPUT_PATH',
      'tmp/last-email-preview.html',
    ),
    smtp: {
      host: readString(env, 'SMTP_HOST', 'smtp.gmail.com'),
      port: readNumber(env, 'SMTP_PORT', 465),
      secure: readBoolean(env, 'SMTP_SECURE', true),
      user: smtpUser,
      pass: readString(env, 'SMTP_PASS', ''),
      from: mailFrom,
      to: mailTo,
    },
  };
}

/**
 * Fails fast with an actionable message instead of silently losing state
 * or sending an email with incomplete credentials.
 */
export function validateConfig(
  config: AppConfig,
  env: Env = process.env,
): void {
  const errors: string[] = [];

  if (config.minMatchScore < 0 || config.minMatchScore > 100) {
    errors.push('MIN_MATCH_SCORE must be between 0 and 100.');
  }
  if (config.maxJobsInEmail < 1 || config.maxJobsInEmail > 100) {
    errors.push('MAX_JOBS_IN_EMAIL must be between 1 and 100.');
  }
  if (config.requestTimeoutMs < 2000) {
    errors.push('REQUEST_TIMEOUT_MS must be at least 2000 ms.');
  }
  if (config.smtp.port < 1 || config.smtp.port > 65535) {
    errors.push('SMTP_PORT must be a valid TCP port.');
  }

  if (!config.dryRun) {
    if (!config.smtp.user)
      errors.push('SMTP_USER is required when DRY_RUN=false.');
    if (!config.smtp.pass)
      errors.push('SMTP_PASS is required when DRY_RUN=false.');
    if (!config.smtp.from)
      errors.push('MAIL_FROM is required when DRY_RUN=false.');
    if (!config.smtp.to) errors.push('MAIL_TO is required when DRY_RUN=false.');
  }

  // The Azure Functions filesystem is ephemeral. Without Table Storage the
  // deduplication history would be lost between runs.
  const runningInAzure = Boolean(
    env.WEBSITE_INSTANCE_ID || env.WEBSITE_SITE_NAME,
  );
  if (runningInAzure && !config.azureStorageConnectionString) {
    errors.push(
      'AZURE_STORAGE_CONNECTION_STRING is required in Azure to persist seen jobs.',
    );
  }

  if (errors.length > 0) {
    throw new Error(`Invalid configuration:\n- ${errors.join('\n- ')}`);
  }
}

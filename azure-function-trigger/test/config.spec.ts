import { loadConfig, validateConfig } from '../src/core/config';

describe('config', () => {
  it('applies sensible defaults', () => {
    const config = loadConfig({});

    expect(config.dryRun).toBe(true);
    expect(config.minMatchScore).toBe(45);
    expect(config.maxJobsInEmail).toBe(25);
    expect(config.requestTimeoutMs).toBe(15000);
    expect(config.enableBumeran).toBe(true);
    expect(config.enableGreenhouse).toBe(true);
    expect(config.greenhouseBoards).toContain('gitlab');
    expect(config.allowUnverifiedForeignRemote).toBe(false);
    expect(config.adzunaAppId).toBe('');
    expect(config.adzunaAppKey).toBe('');
    expect(config.smtp.host).toBe('smtp.gmail.com');
    expect(config.smtp.port).toBe(465);
    expect(config.smtp.secure).toBe(true);
  });

  it('parses numbers and booleans from string env values', () => {
    const config = loadConfig({
      DRY_RUN: 'false',
      MIN_MATCH_SCORE: '60',
      MAX_JOBS_IN_EMAIL: '10',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      ENABLE_DIRECT_SCRAPERS: 'true',
      ENABLE_BUMERAN: 'false',
      ENABLE_GREENHOUSE: 'false',
      GREENHOUSE_BOARDS: ' Stripe, gitlab ,stripe ',
      ALLOW_UNVERIFIED_FOREIGN_REMOTE: 'true',
      ADZUNA_APP_ID: 'app-id',
      ADZUNA_APP_KEY: 'app-key',
    });

    expect(config.dryRun).toBe(false);
    expect(config.minMatchScore).toBe(60);
    expect(config.maxJobsInEmail).toBe(10);
    expect(config.smtp.port).toBe(587);
    expect(config.smtp.secure).toBe(false);
    expect(config.enableDirectScrapers).toBe(true);
    expect(config.enableBumeran).toBe(false);
    expect(config.enableGreenhouse).toBe(false);
    expect(config.greenhouseBoards).toEqual(['stripe', 'gitlab']);
    expect(config.allowUnverifiedForeignRemote).toBe(true);
    expect(config.adzunaAppId).toBe('app-id');
    expect(config.adzunaAppKey).toBe('app-key');
  });

  it('requires SMTP credentials when DRY_RUN=false', () => {
    const config = loadConfig({ DRY_RUN: 'false' });

    expect(() => validateConfig(config, {})).toThrow(/SMTP_USER is required/);
  });

  it('requires Azure Table Storage when running in Azure', () => {
    const config = loadConfig({ DRY_RUN: 'true' });

    expect(() =>
      validateConfig(config, { WEBSITE_INSTANCE_ID: 'instance-1' }),
    ).toThrow(/AZURE_STORAGE_CONNECTION_STRING is required/);
  });

  it('allows local dry-run without Azure storage', () => {
    const config = loadConfig({ DRY_RUN: 'true' });

    expect(() => validateConfig(config, {})).not.toThrow();
  });
});

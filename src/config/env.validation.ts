import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  TRIGGER_API_KEY: Joi.string().min(8).default('dev-local-api-key'),

  ENABLE_INTERNAL_CRON: Joi.boolean().default(false),
  CRON_EXPRESSION: Joi.string().default('0 8 * * *'),
  TIMEZONE: Joi.string().default('America/Lima'),

  MIN_MATCH_SCORE: Joi.number().min(0).max(100).default(45),
  MAX_JOBS_IN_EMAIL: Joi.number().min(1).max(100).default(25),
  SEND_EMAIL_WHEN_EMPTY: Joi.boolean().default(false),

  REQUEST_TIMEOUT_MS: Joi.number().min(2000).max(60000).default(15000),
  ENABLE_DIRECT_SCRAPERS: Joi.boolean().default(false),
  JSEARCH_API_KEY: Joi.string().allow('').default(''),
  SERPAPI_KEY: Joi.string().allow('').default(''),

  AZURE_STORAGE_CONNECTION_STRING: Joi.string().allow('').default(''),
  AZURE_TABLE_NAME: Joi.string().default('SeenJobOffers'),
  LOCAL_SEEN_JOBS_PATH: Joi.string().default('data/seen-jobs.json'),

  DRY_RUN: Joi.boolean().default(true),
  DRY_RUN_OUTPUT_PATH: Joi.string().default('tmp/last-email-preview.html'),
  SMTP_HOST: Joi.string().default('smtp.gmail.com'),
  SMTP_PORT: Joi.number().default(465),
  SMTP_SECURE: Joi.boolean().default(true),
  SMTP_USER: Joi.string().allow('').default(''),
  SMTP_PASS: Joi.string().allow('').default(''),
  MAIL_FROM: Joi.string().allow('').default(''),
  MAIL_TO: Joi.string().allow('').default(''),
});

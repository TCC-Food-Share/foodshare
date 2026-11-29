export const JOB_NOT_FOUND = 'JOB_NOT_FOUND';

export const UNVERIFIED_ACCOUNTS_CLEANUP_JOB = 'unverified-accounts-cleanup';

/** RN48: conta com e-mail não confirmado é apagada depois de 24 horas. */
export const UNVERIFIED_ACCOUNT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const ORDER_EXPIRATION_JOB = 'order-expiration';

export const ORDER_EXPIRATION_DAYS = 7;

export const DAILY_JOBS = 'daily-jobs';

export const DAILY_JOBS_CRON = '0 8 * * *';

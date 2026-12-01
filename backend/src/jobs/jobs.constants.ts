import { OrderReminderKind } from '../../generated/prisma/client';

export const JOB_NOT_FOUND = 'JOB_NOT_FOUND';

export const UNVERIFIED_ACCOUNTS_CLEANUP_JOB = 'unverified-accounts-cleanup';

/** RN48: conta com e-mail não confirmado é apagada depois de 24 horas. */
export const UNVERIFIED_ACCOUNT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const ORDER_EXPIRATION_JOB = 'order-expiration';

export const ORDER_EXPIRATION_DAYS = 7;

export const DAILY_JOBS = 'daily-jobs';

export const DAILY_JOBS_CRON = '0 8 * * *';

export const ESTABLISHMENT_REMINDERS_JOB = 'establishment-reminders';

export const ENTITY_REMINDERS_JOB = 'entity-reminders';

export const REMINDER_WINDOWS: Record<OrderReminderKind, { from: number; to: number }> = {
  [OrderReminderKind.ESTABLISHMENT_DAY_5]: { from: 5, to: 6 },
  [OrderReminderKind.ENTITY_DAY_3]: { from: 3, to: 6 },
  [OrderReminderKind.ENTITY_DAY_7]: { from: 7, to: 13 },
};

import path from 'node:path';

export const PLAN_LIMITS = {
  free: {
    name: 'Free Starter',
    monthlyPriceUsd: 0,
    maxActivePackets: 3,
    allowPinLock: false,
    allowAutoReminders: false,
    allowExpiryAlerts: false,
    maxFileBytes: 5 * 1024 * 1024
  },
  solo: {
    name: 'Solo',
    monthlyPriceUsd: 29,
    maxActivePackets: Infinity,
    allowPinLock: true,
    allowAutoReminders: true,
    allowExpiryAlerts: false,
    maxFileBytes: 10 * 1024 * 1024
  },
  studio: {
    name: 'Studio',
    monthlyPriceUsd: 59,
    maxActivePackets: Infinity,
    allowPinLock: true,
    allowAutoReminders: true,
    allowExpiryAlerts: true,
    maxFileBytes: 10 * 1024 * 1024
  },
  firm: {
    name: 'Firm',
    monthlyPriceUsd: 119,
    maxActivePackets: Infinity,
    allowPinLock: true,
    allowAutoReminders: true,
    allowExpiryAlerts: true,
    maxFileBytes: 10 * 1024 * 1024
  }
};

export function loadConfig(overrides = {}) {
  const port = Number(overrides.port ?? process.env.PORT ?? 3000);
  const host = overrides.host ?? process.env.HOST ?? '0.0.0.0';
  const dataDir = path.resolve(overrides.dataDir ?? process.env.DATA_DIR ?? './data');
  const appBaseUrl = (overrides.appBaseUrl ?? process.env.APP_BASE_URL ?? `http://localhost:${port}`).replace(/\/+$/, '');
  const resendApiKey = overrides.resendApiKey ?? process.env.RESEND_API_KEY ?? '';
  const fromEmail = overrides.fromEmail ?? process.env.FROM_EMAIL ?? 'onboarding@chasepacket.local';
  const reminderPollMs = Number(overrides.reminderPollMs ?? process.env.REMINDER_POLL_MS ?? 60000);
  const trustProxy = Boolean(overrides.trustProxy ?? (process.env.TRUST_PROXY === 'true'));
  const secureCookies = Boolean(overrides.secureCookies ?? (process.env.COOKIE_SECURE === 'true' || appBaseUrl.startsWith('https://')));

  return {
    port,
    host,
    dataDir,
    dbPath: overrides.dbPath ?? path.join(dataDir, 'chasepacket.db'),
    uploadsDir: overrides.uploadsDir ?? path.join(dataDir, 'uploads'),
    appBaseUrl,
    resendApiKey,
    fromEmail,
    reminderPollMs,
    trustProxy,
    secureCookies,
    sessionTtlMs: 7 * 24 * 60 * 60 * 1000,
    maxJsonBytes: 256 * 1024,
    maxMultipartBytes: 11 * 1024 * 1024,
    maxUploadFileBytes: 10 * 1024 * 1024
  };
}

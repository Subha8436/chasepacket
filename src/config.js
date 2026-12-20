import path from 'node:path';

export const PLAN_LIMITS = {
  free: {
    name: 'Free Starter',
    monthlyPriceUsd: 0,
    monthlyPriceInr: 0,
    maxActivePackets: 3,
    allowPinLock: false,
    allowAutoReminders: false,
    allowExpiryAlerts: false,
    maxFileBytes: 5 * 1024 * 1024
  },
  solo: {
    name: 'Solo',
    monthlyPriceUsd: 29,
    monthlyPriceInr: 2499,
    maxActivePackets: Infinity,
    allowPinLock: true,
    allowAutoReminders: true,
    allowExpiryAlerts: false,
    maxFileBytes: 10 * 1024 * 1024
  },
  studio: {
    name: 'Studio',
    monthlyPriceUsd: 59,
    monthlyPriceInr: 4999,
    maxActivePackets: Infinity,
    allowPinLock: true,
    allowAutoReminders: true,
    allowExpiryAlerts: true,
    maxFileBytes: 10 * 1024 * 1024
  },
  firm: {
    name: 'Firm',
    monthlyPriceUsd: 119,
    monthlyPriceInr: 9999,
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
  const tursoDatabaseUrl = overrides.tursoDatabaseUrl ?? process.env.TURSO_DATABASE_URL ?? '';
  const tursoAuthToken = overrides.tursoAuthToken ?? process.env.TURSO_AUTH_TOKEN ?? '';
  const storageDriver = overrides.storageDriver ?? process.env.STORAGE_DRIVER ?? (tursoDatabaseUrl ? 'db_blob' : 'local');

  // Email providers (EMAIL_ENABLED=false acts as a strict production kill-switch even when keys are configured)
  const emailEnabled = Boolean(overrides.emailEnabled ?? (process.env.EMAIL_ENABLED !== 'false'));
  const resendApiKey = overrides.resendApiKey ?? process.env.RESEND_API_KEY ?? '';
  const brevoApiKey = overrides.brevoApiKey ?? process.env.BREVO_API_KEY ?? '';
  const smtpHost = overrides.smtpHost ?? process.env.SMTP_HOST ?? '';
  const smtpPort = Number(overrides.smtpPort ?? process.env.SMTP_PORT ?? 587);
  const smtpUser = overrides.smtpUser ?? process.env.SMTP_USER ?? '';
  const smtpPass = overrides.smtpPass ?? process.env.SMTP_PASS ?? '';
  const smtpSecure = Boolean(overrides.smtpSecure ?? (process.env.SMTP_SECURE === 'true' || smtpPort === 465));
  const fromEmail = overrides.fromEmail ?? process.env.FROM_EMAIL ?? 'onboarding@chasepacket.local';
  const supportEmail = overrides.supportEmail ?? process.env.SUPPORT_EMAIL ?? 'support@chasepacket.local';
  const adminEmail = String(overrides.adminEmail ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();

  // Payment / Billing providers
  const billingMode = overrides.billingMode ?? process.env.BILLING_MODE ?? 'disabled'; // disabled | sandbox | dodo | razorpay
  const billingWebhookSecret = overrides.billingWebhookSecret ?? process.env.BILLING_WEBHOOK_SECRET ?? '';
  const dodoApiKey = overrides.dodoApiKey ?? process.env.DODO_PAYMENTS_API_KEY ?? '';
  const dodoWebhookSecret = overrides.dodoWebhookSecret ?? process.env.DODO_WEBHOOK_SECRET ?? '';
  const razorpayKeyId = overrides.razorpayKeyId ?? process.env.RAZORPAY_KEY_ID ?? '';
  const razorpayKeySecret = overrides.razorpayKeySecret ?? process.env.RAZORPAY_KEY_SECRET ?? '';
  const razorpayWebhookSecret = overrides.razorpayWebhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? '';

  const reminderPollMs = Number(overrides.reminderPollMs ?? process.env.REMINDER_POLL_MS ?? 60000);
  const trustProxy = Boolean(overrides.trustProxy ?? (process.env.TRUST_PROXY === 'true'));
  const secureCookies = Boolean(overrides.secureCookies ?? (process.env.COOKIE_SECURE === 'true' || appBaseUrl.startsWith('https://')));

  return {
    port,
    host,
    dataDir,
    dbPath: overrides.dbPath ?? path.join(dataDir, 'chasepacket.db'),
    uploadsDir: overrides.uploadsDir ?? path.join(dataDir, 'uploads'),
    tursoDatabaseUrl,
    tursoAuthToken,
    storageDriver,
    appBaseUrl,
    emailEnabled,
    resendApiKey,
    brevoApiKey,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpSecure,
    fromEmail,
    supportEmail,
    adminEmail,
    billingMode,
    billingWebhookSecret,
    dodoApiKey,
    dodoWebhookSecret,
    razorpayKeyId,
    razorpayKeySecret,
    razorpayWebhookSecret,
    reminderPollMs,
    trustProxy,
    secureCookies,
    sessionTtlMs: 7 * 24 * 60 * 60 * 1000,
    maxJsonBytes: 256 * 1024,
    maxMultipartBytes: 11 * 1024 * 1024,
    maxUploadFileBytes: 10 * 1024 * 1024
  };
}

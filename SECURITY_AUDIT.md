# Security Audit & Verification Report — ChasePacket

**Last Updated:** 2026-12-18  
**Verification Scope:** Full-stack v1.0 + Phase 2–9 upgrades (Turso/SQLite persistence, `db_blob` storage, STARTTLS SMTP mailer, Dodo/Razorpay/Sandbox webhooks, backup/restore).

## 1. Verified Security Controls
- **Authentication & Sessions:** `scrypt` (16-byte random salt, 64-byte key) + `timingSafeEqual`; 256-bit opaque session tokens stored as SHA-256 hashes; `HttpOnly`, `SameSite=Lax`, configurable `COOKIE_SECURE`.
- **CSRF & Tenant Isolation:** Timing-safe `X-CSRF-Token` verification on all mutating authenticated routes; all workspace queries scoped by `workspace_id = ?`.
- **Rate Limiting:** `trustProxy` defaults to `false` (ignores forged `X-Forwarded-For`); dual per-IP+packet (`5/15m`) and global per-packet (`20/15m`) PIN lock throttling.
- **File Uploads & Persistence:** Plan size limits (5 MB Free, 10 MB paid), extension + MIME allowlist + magic-byte inspection, `randomHex(16)` names, `Content-Disposition: attachment`, and `db_blob` storage option for ephemeral PaaS hosts.
- **Transactional Email Security:** Header CRLF sanitization (`sanitizeHeaderValue`) and SMTP dot-stuffing in `src/services/mailer.js`; TLS hostname verification via `servername`.
- **Billing Webhook Security:** Provider-specific HMAC-SHA256 verification (`verifyWebhookSignature` with `timingSafeStringEqual`) + `webhook_events` (`UNIQUE(provider, external_event_id)`) deduplication + strict separation of `is_sandbox = 1` from live MRR.
- **Backup & Restore Integrity:** SHA-256 archive checksum and per-blob SHA-256 verification in `scripts/backup.js` and `scripts/restore.js`.
- **India DPDP Act 2023 & Billing Readiness:** Draft Data Fiduciary/Processor notices, Data Principal export/erasure controls, and RBI e-mandate / GST LUT placeholders documented in `public/privacy.html` & `public/terms.html` (marked for qualified human legal/CA review).

## 2. Hard Blockers Requiring Owner Action
- No live `TURSO_DATABASE_URL`, `RESEND_API_KEY`/`BREVO_API_KEY`, `DODO_PAYMENTS_API_KEY`/`RAZORPAY_KEY_ID`, or Render deployment account credentials are present in this environment.

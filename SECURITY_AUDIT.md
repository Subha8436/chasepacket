# Security Audit & Verification Report — ChasePacket

**Last Updated:** 2026-12-19  
**Verification Scope:** Full-stack v1.1.4 (Turso/SQLite persistence, `db_blob` storage, STARTTLS SMTP/Brevo/Resend mailer, Dodo/Razorpay/Sandbox webhooks, backup/restore, UI/UX CSP & sanitization).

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
- **Resolved:** `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `APP_BASE_URL`, and Render live deployment are **configured and verified** (`https://chasepacket.onrender.com/health` reports `db: "turso_http"`, `storage: "db_blob"`).
- **Still pending (owner credentials):** `BREVO_API_KEY` + verified `FROM_EMAIL` (recommended ₹0 email setup) or `RESEND_API_KEY`, payment merchant credentials (`DODO_PAYMENTS_API_KEY` / `RAZORPAY_KEY_ID`), and `SUPPORT_EMAIL` prior to commercial launch.
- **Cross-Tenant Analytics Isolation (`1.1.5`):** Fixed leak where any authenticated workspace could view platform-wide `publicFunnel`, prospect `referralSources` (e.g., `beta_sidhi`), and global live MRR/tx counts. Platform metrics are now gated strictly behind `ADMIN_EMAIL` (`includePlatformMetrics: false` for all regular tenants).
- **Additional UI/CSP checks added (`1.1.4`):** `tests/ui.test.js` enforces zero inline `<script>` / `on*=` handlers across all 9 HTML pages, CSP `script-src 'self'` on `/app`, `esc()` XSS escaping, non-leaky HTTP error mapping, and `sanitizeRefTag()` allowlisting (`[a-z0-9_-]{1,40}`) for all `?ref=` attribution inputs.

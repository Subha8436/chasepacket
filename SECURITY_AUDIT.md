# Security Audit & Verification Report — ChasePacket

**Last Updated:** 2026-12-20  
**Verification Scope:** Full-stack v1.1.6 (Turso/SQLite persistence, `db_blob` storage, STARTTLS SMTP/Brevo/Resend mailer with `replyTo` sanitization, Dodo/Razorpay/Sandbox webhooks, backup/restore, UI/UX CSP & sanitization, read-only `kiranabook.online` DNS baseline).

## 1. Verified Security Controls
- **Authentication & Sessions:** `scrypt` (16-byte random salt, 64-byte key) + `timingSafeEqual`; 256-bit opaque session tokens stored as SHA-256 hashes; `HttpOnly`, `SameSite=Lax`, configurable `COOKIE_SECURE`.
- **CSRF & Tenant Isolation:** Timing-safe `X-CSRF-Token` verification on all mutating authenticated routes; all workspace queries scoped by `workspace_id = ?`.
- **Rate Limiting:** `trustProxy` defaults to `false` (ignores forged `X-Forwarded-For`); dual per-IP+packet (`5/15m`) and global per-packet (`20/15m`) PIN lock throttling.
- **File Uploads & Persistence:** Plan size limits (5 MB Free, 10 MB paid), extension + MIME allowlist + magic-byte inspection, `randomHex(16)` names, `Content-Disposition: attachment`, and `db_blob` storage option for ephemeral PaaS hosts.
- **Transactional Email Security:** Header CRLF sanitization (`sanitizeHeaderValue`), address stripping (`sanitizeSmtpAddress`), optional non-`.local` `replyTo` routing (`resolveReplyToAddress`), and SMTP dot-stuffing in `src/services/mailer.js`; TLS hostname verification via `servername`.
- **Email Domain & DNS Safety Baseline (`2026-12-20`, Read-Only Check):**
  - Confirmed `kiranabook.online` uses Zoho Mail (`mx/mx2/mx3.zoho.in`), root SPF (`v=spf1 include:zoho.in ~all`), Zoho DKIM (`zmail._domainkey`), and parent DMARC (`v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;`).
  - Confirmed `notify.kiranabook.online` is unused (`ENOTFOUND`), allowing isolated subdomain authentication without touching any root Zoho record or website DNS.
  - **Prohibited:** Do **not** send from `@gmail.com` (fails DMARC alignment) and do **not** use `gajrakkha.vercel.app` (belongs to another project).
  - **Safety Gate:** **Controlled Delivery Test PASSED (`2026-12-20`)** — test email from `chasepacket@notify.kiranabook.online` arrived in Zoho Inbox (`subhasish@kiranabook.online`) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, **`header.from=notify.kiranabook.online`**. Global `EMAIL_ENABLED=false` **remains ON** pending pre-activation hardening in [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md) (manual reminder cooldown, max 3 retry cap, and short revision-notice dedupe). Strictly transactional emails only (zero cold/bulk outreach via Brevo).
- **Billing Webhook Security:** Provider-specific HMAC-SHA256 verification (`verifyWebhookSignature` with `timingSafeStringEqual`) + `webhook_events` (`UNIQUE(provider, external_event_id)`) deduplication + strict separation of `is_sandbox = 1` from live MRR.
- **Backup & Restore Integrity:** SHA-256 archive checksum and per-blob SHA-256 verification in `scripts/backup.js` and `scripts/restore.js`.
- **India DPDP Act 2023 & Billing Readiness:** Draft Data Fiduciary/Processor notices, Data Principal export/erasure controls, and RBI e-mandate / GST LUT placeholders documented in `public/privacy.html` & `public/terms.html` (marked for qualified human legal/CA review).

## 2. Hard Blockers Requiring Owner Action
- **Resolved:** `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `APP_BASE_URL`, and Render live deployment are **configured and verified** (`https://chasepacket.onrender.com/health` reports `db: "turso_http"`, `storage: "db_blob"`).
- **Still pending (owner credentials):** `BREVO_API_KEY` + authenticated `FROM_EMAIL=chasepacket@notify.kiranabook.online` + monitored `SUPPORT_EMAIL` (**after** subdomain DNS verification — see **D-009**), payment merchant credentials (`DODO_PAYMENTS_API_KEY` / `RAZORPAY_KEY_ID`).
- **Cross-Tenant Analytics Isolation (`1.1.5`):** Fixed leak where any authenticated workspace could view platform-wide `publicFunnel`, prospect `referralSources` (e.g., `beta_sidhi`), and global live MRR/tx counts. Platform metrics are now gated strictly behind `ADMIN_EMAIL` (`includePlatformMetrics: false` for all regular tenants).
- **Admin-Only Controlled Email-Test Endpoint (`1.1.8`):** `POST /api/admin/email-test` enforces session auth (`401`), timing-safe CSRF (`403 CSRF_FAILED`), exact `ADMIN_EMAIL` match (`403 FORBIDDEN`), strict sliding rate limits (`3/15m` per user and global → `429`), and explicit recipient lock (`400 RECIPIENT_LOCKED` on caller-supplied `to`/`recipient`/`email`). Overrides `emailEnabled: true` only inside a local config clone without changing global `EMAIL_ENABLED=false`.
- **Email Abuse & Retry Hardening (`1.2.0`):** Added DB-backed 10-minute per-packet manual reminder cooldown (`429 REMINDER_COOLDOWN`) + per-workspace `15/15m` burst cap, `MAX_CONSECUTIVE_FAILURES = 3` retry stop (`next_reminder_at = NULL`), 2-minute revision-notice dedupe (`revisionNoticeSkipped: true`), and explicit `initial_invite` audit tagging.
- **Additional UI/CSP checks added (`1.1.4`):** `tests/ui.test.js` enforces zero inline `<script>` / `on*=` handlers across all 9 HTML pages, CSP `script-src 'self'` on `/app`, `esc()` XSS escaping, non-leaky HTTP error mapping, and `sanitizeRefTag()` allowlisting (`[a-z0-9_-]{1,40}`) for all `?ref=` attribution inputs.

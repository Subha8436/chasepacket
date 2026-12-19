# Changelog

## [1.1.2] - 2026-12-19
### Beta Readiness & Acquisition (No New Features)
- Added honest **Manual Sharing Mode** banner when `emailProvider === 'outbox_audit_mode'` in `public/app.html` & `public/app.js`, plus mobile-safe copy fallback (`copyTextReliable`), **Copy Share Message**, **Share on WhatsApp**, and **Open in Email** actions inside packet review.
- Added `overflow-wrap: anywhere` on `.alert` in `public/styles.css` so long portal URLs never overflow narrow mobile screens.
- Replaced generic prospects with **5 verified Indian bookkeeping/CA & boutique agency businesses**, added 7-day zero-budget acquisition campaign, demo script, and KPI tracker in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) and [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md).

## [1.1.1] - 2026-12-18
### Deployment & Launch Operations
- Pinned Node `22.14.0` via `.node-version` and `render.yaml` (`NODE_VERSION`), set `BILLING_MODE=sandbox` with `generateValue: true` for `BILLING_WEBHOOK_SECRET`, and audited zero-paid-resource compliance.
- Added [DEPLOYMENT_CHECKLIST.md](./DEPLOYMENT_CHECKLIST.md), [SMOKE_TEST_REPORT.md](./SMOKE_TEST_REPORT.md), and [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) (5 real bookkeeping & boutique agency beta prospects).

## [1.1.0] - 2026-12-18
### Added
- **Persistent Cloud Architecture:** Added `src/db/adapter.js` (`LocalSqliteAdapter` + `TursoHttpAdapter`) and `src/services/storage.js` (`local` + `db_blob` storage) so Render Free Tier restarts/redeploys retain all DB rows and uploaded files at ₹0 without a credit card.
- **Real Transactional Email:** Added `src/services/mailer.js` supporting Resend, Brevo, and zero-dependency STARTTLS/TLS SMTP (`AUTH PLAIN`) with revision-request auto-notifications; verified live against Ethereal Email (`smtp.ethereal.email:587`).
- **Monetization & Webhooks:** Added `src/services/billing.js` supporting Dodo Payments, Razorpay Subscriptions, and HMAC-signed Sandbox webhooks with idempotent `webhook_events` deduplication and `billing_transactions` reconciliation.
- **Backup & Restore:** Added `scripts/backup.js` and `scripts/restore.js` with SHA-256 archive and per-blob integrity verification.
- **Deployment & CI:** Added `render.yaml`, `Dockerfile`, and `.github/workflows/ci.yml`.
- **SEO, Onboarding & Legal:** Added `/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative`, `/sitemap.xml`, `/robots.txt`, 1-click Sample Demo Packet (`POST /api/packets/demo`), and India DPDP Act 2023 / RBI / GST draft legal notices.

## [1.0.0] - 2026-12-18
- Built full-stack ChasePacket MVP, security audit fixes, and initial test suite.

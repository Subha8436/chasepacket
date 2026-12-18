# Changelog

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

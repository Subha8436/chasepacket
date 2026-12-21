# Changelog

## [1.2.7] - 2026-12-21
### Production Copy Consistency & `/privacy` Raw HTTP Verification (No New Features)
- **`/for/bookkeepers` ([seo-bookkeepers.html](./public/seo-bookkeepers.html)):** Removed stale *"Zero Seasonal Lockouts"*, *"Tax season shouldn't force an emergency upgrade."*, and *"Solo ($29/mo) and up include unlimited active client packets."* card; replaced with accurate Free Starter beta limits (`3 active packets`, `5 MB maximum uploads`, higher-capacity paid tiers `planned and unavailable during beta`, zero paid prices shown as available). Added prominent **Beta Notice — Synthetic Data Only** banner immediately before the main registration CTA (`bk_hero_start`).
- **`/privacy` live mismatch investigation:** Compared raw HTTP response (`https://chasepacket.onrender.com/privacy`) directly against `public/privacy.html` on `main`. Live server serves `cache-control: no-cache`, `cf-cache-status: DYNAMIC`, the full synthetic/test-data-only beta notice, and dynamic `SUPPORT_EMAIL` injection (`info@kiranabook.online`). No code, routing, or caching defect found in `public/privacy.html` or [server.js](./src/server.js).
- **Regression tests ([ui.test.js](./tests/ui.test.js)):** Added `v1.2.7` test verifying `/for/bookkeepers` forbids stale lockout/`$29/mo` claims and places the synthetic/test-data-only warning before the hero CTA.

## [1.2.6] - 2026-12-21
### Final Factual Correction (Copy & Documentation Only — No New Features)
- **Reminder wording:** Removed homepage claim of active scheduled reminders ([landing.html](./public/landing.html)); distinguished live invite/revision/manual-nudge emails from unavailable Free Beta scheduled auto-reminders; renamed Reminder Outbox to **Email & Nudge Audit Log** and disabled `#btn-run-reminders` on Free plans ([app.html](./public/app.html), [app.js](./public/app.js)).
- **Payment-link wording:** Accurately described existing `payment_url` / `payment_reference` support as **manual external payment-link & unverified client-submitted reference capture** (ChasePacket does not process or verify payments; distinct from disabled ChasePacket subscription billing) across [landing.html](./public/landing.html), [seo-agencies.html](./public/seo-agencies.html), [seo-bookkeepers.html](./public/seo-bookkeepers.html), [app.html](./public/app.html), [app.js](./public/app.js), [portal.html](./public/portal.html), [portal.js](./public/portal.js), and [terms.html](./public/terms.html).
- **Prospect buckets (`1 + 2 + 17 + 1 + 4 = 25`):** Marked `ABMCO` published headcount inconsistent (`12` vs `12+`, unconfirmed 1–15), retained `Jigar Shah & Associates` (2 named partners, 500+ clients, total `UNKNOWN`), moved `Pujara & Co.` to **High Client-Volume / Headcount `UNKNOWN`**, and relabeled Wave 1 as **5 discovery candidates** (`0` confirmed 1–15 firms) across [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), [PROJECT_STATUS.md](./PROJECT_STATUS.md), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md).

## [1.2.5] - 2026-12-20
### Final Acquisition Accuracy Pass
- Reclassified **Prakash N & Associates** (30+ executives / 25 in 2025) to mid-sized reserve; removed incorrect `~15` headcount.
- Updated Wave 1 candidate #3 to **Jigar Shah & Associates** (`https://jigarshahca.in/contact`, 2 named partners, total staff `UNKNOWN`); kept **ABMCO** (12 published professionals) as the only confirmed 1–15 candidate; added verified contact-page URLs (`abmco.in/#contact`, `sumkandco.com/#contact`, `jigarshahca.in/contact`, `taxomic.com/#contact`, `cadshetty.co.in/contact`, `cadeoassociates.com/contact`).
- Corrected complete, current ready-to-send personalized draft count strictly to **`5`** across [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), and [PROJECT_STATUS.md](./PROJECT_STATUS.md).
- Clarified **PIN lock**, **scheduled auto-reminders**, **deposit link tracking**, **expiring doc alerts**, and **paid tiers** as **planned / unavailable during beta** across [landing.html](./public/landing.html), [seo-agencies.html](./public/seo-agencies.html), and [app.html](./public/app.html).
- Updated [OWNER_ACTIONS.md](./OWNER_ACTIONS.md). **Feature development stopped; `EMAIL_ENABLED=true` (`brevo`) and `billingMode: "disabled"` unchanged; zero emails sent.**

## [1.2.4] - 2026-12-20
### Pre-Outreach Readiness Audit, Trust/Legal Accuracy & Prospect Requalification
- **Privacy & Terms ([privacy.html](./public/privacy.html), [terms.html](./public/terms.html), [server.js](./src/server.js)):** Documented actual providers (`Render`, `Turso`, `Brevo`), injected configured `SUPPORT_EMAIL` dynamically (zero hardcoded placeholder), removed unverified region/retention/certification claims, stated paid checkout is disabled during beta, added bearer-credential warning, and added synthetic-data beta notice retaining Draft for Review status.
- **India Positioning & Plan Honesty ([database.js](./src/db/database.js), [landing.html](./public/landing.html), [seo-bookkeepers.html](./public/seo-bookkeepers.html), [seo-compare-content-snare.html](./public/seo-compare-content-snare.html), [app.html](./public/app.html), [app.js](./public/app.js)):** Moved `tpl_india_gst_monthly` to primary template slot, removed US `W-9` references from India-focused pages, removed undated third-party competitor prices, displayed exact Free Starter limits (`3 active`, `5 MB`, no PIN, no auto-reminders), and disabled paid checkout buttons when `billingMode === 'disabled'`.
- **Admin Email Card Guard ([app.js](./public/app.js), [app.html](./public/app.html)):** Hidden `#admin-email-test-card` whenever `emailProvider !== 'outbox_audit_mode'` and clarified its wording.
- **Prospect Requalification & Documentation Reconciliation:** Requalified all 25 records (moved Sidhi, N D Savla, TaxKitab, and Pujara to larger-firm reserve; verified `ABMCO ~12+`, `Prakash N ~15`, `S U M K 3 partners`, `Taxomic GST IMS`), rewrote Top 5 question-led drafts, and reconciled [PROJECT_STATUS.md](./PROJECT_STATUS.md), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md), [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md), and [SECURITY_AUDIT.md](./SECURITY_AUDIT.md).

## [1.2.3] - 2026-12-20
### First Customer Acquisition Sprint (₹0 Budget — Conversion & Prospecting)
- Focused acquisition on **small, independent Indian CA, GST & bookkeeping firms**; expanded verified prospect list to **25 real firms** with source URLs and **15 ready-to-send personalized drafts** (plus templates, LinkedIn/WhatsApp messages, follow-up, 40s demo script, and objection guide) in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).
- Built 7-day measurable acquisition tracker in [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md) (targets vs. verified actuals).
- Fixed 5 low-risk conversion blockers: defaulted `#btn-onboarding-create` to `tpl_india_gst_monthly` ([app.js](./public/app.js)), updated landing preview cards to GST invoices / PAN / W-9 ([landing.html](./public/landing.html)), clarified live email + WhatsApp support on [seo-bookkeepers.html](./public/seo-bookkeepers.html), clarified invite/WhatsApp checkbox label, and removed stale "email unavailable" copy in [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md) & [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).
- Updated [PROJECT_STATUS.md](./PROJECT_STATUS.md) and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md). **No emails sent, billing remains disabled, `EMAIL_ENABLED=true` unchanged.**

## [1.2.2] - 2026-12-20
### Permanent Portal Token Rotation & Incident Containment
- Added authenticated, CSRF-protected, tenant-scoped, rate-limited (`5/15m` per packet & workspace) `POST /api/packets/:id/rotate-token` ([api.js](./src/routes/api.js)) using `crypto.randomBytes(24)` (`randomHex(24)`, 48 lowercase hex chars) with atomic conditional `UPDATE`.
- Invalidates the old link (`404 PORTAL_NOT_FOUND`) and all previously issued PIN unlock cookies immediately; rejects archived packets (`409 PACKET_ARCHIVED`); preserves all packet items, uploaded files, approvals, and `reminder_logs`; logs non-secret `portal_token_rotated` audit event; sends **zero** automatic emails.
- Added confirmation-protected **Rotate Portal Link** button (`#dm-rotate-btn`) in packet detail modal ([app.js](./public/app.js)) displaying the rotated link only to the authenticated business user with Copy Link support.
- Added full integration test suite in [tests/rotate-token.test.js](./tests/rotate-token.test.js).
- Updated [PROJECT_STATUS.md](./PROJECT_STATUS.md), [SECURITY_AUDIT.md](./SECURITY_AUDIT.md), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md). *(Archived QA packet untouched; zero production tokens rotated during deployment; `EMAIL_ENABLED=true` and `billingMode: "disabled"` unchanged.)*

## [1.2.1] - 2026-12-20
### Scheduler Batch Cap (`MAX_REMINDERS_PER_RUN = 5`) & FIFO Ordering
- Enforced conservative **`MAX_REMINDERS_PER_RUN = 5`** hard cap (clamped against oversized caller overrides) and FIFO ordering (`ORDER BY p.next_reminder_at ASC, p.created_at ASC`) in `processDueReminders()` ([reminders.js](./src/services/reminders.js)); returns `batchLimit: 5` on `POST /api/reminders/run` ([api.js](./src/routes/api.js)).
- Free-plan due rows clear `next_reminder_at = NULL` without consuming the 5-email batch; deferred eligible packets remain scheduled for later ticks.
- Added automated test in [tests/mailer.test.js](./tests/mailer.test.js) covering batch cap clamping, FIFO order, `workspaceId` isolation, deferred-reminder preservation, and exact audit log count.
- Recorded read-only Turso preflight results (`free / completed / NONE: 1`, `free / in_progress / NONE: 1`; **Phase B: `GO`**). **Global `EMAIL_ENABLED=false` remains unchanged.**

## [1.2.0] - 2026-12-20
### Phase A Email Pre-Activation Hardening
- Added DB-backed 10-minute per-packet manual reminder cooldown (`429 REMINDER_COOLDOWN`) + per-workspace `15/15m` burst limiter (`429 RATE_LIMITED`) on `POST /api/packets/:id/remind` ([reminders.js](./src/services/reminders.js), [api.js](./src/routes/api.js)).
- Added `MAX_CONSECUTIVE_FAILURES = 3` cap in [reminders.js](./src/services/reminders.js) so persistent delivery failures clear `next_reminder_at = NULL` instead of looping `+1h` indefinitely.
- Added 2-minute revision-notice deduplication (`revisionNoticeSkipped: true`) and tagged initial invites explicitly as `initial_invite` in `reminder_logs`.
- Added integration tests in [tests/mailer.test.js](./tests/mailer.test.js) covering cooldown, dedupe, `initial_invite` tagging, and 3-failure retry stop.
- Updated [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md), [PROJECT_STATUS.md](./PROJECT_STATUS.md), [SECURITY_AUDIT.md](./SECURITY_AUDIT.md), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md). **Global `EMAIL_ENABLED=false` remains unchanged.**

## [1.1.9] - 2026-12-20
### Verified Zoho Inbox Delivery (`SPF/DKIM/DMARC: PASS`) & Email Trigger Audit
- Recorded verified live inbox delivery of the controlled test email (`chasepacket@notify.kiranabook.online` → `subhasish@kiranabook.online` Zoho Inbox) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, and **`header.from=notify.kiranabook.online`**.
- Audited all 5 customer-facing/admin email triggers and documented pre-activation hardening gaps, phased activation checklist, and <60s rollback procedure in [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md).
- Updated [PROJECT_STATUS.md](./PROJECT_STATUS.md), [SECURITY_AUDIT.md](./SECURITY_AUDIT.md), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md). **Global `EMAIL_ENABLED=false` remains unchanged.**

## [1.1.8] - 2026-12-20
### Admin-Only Controlled Email-Test Endpoint (`D-011`)
- Added `sendControlledTestEmail()` in [mailer.js](./src/services/mailer.js) locked strictly to `config.adminEmail`, cloning config locally with `emailEnabled: true` so global `EMAIL_ENABLED=false` stays untouched.
- Added `POST /api/admin/email-test` in [api.js](./src/routes/api.js) (plus test-friendly `fetchImpl` injection in [server.js](./src/server.js)) enforcing auth (`401`), CSRF (`403`), `ADMIN_EMAIL` role (`403`), rate limit (`3 / 15m` per user & global → `429`), and recipient lock (`400 RECIPIENT_LOCKED`).
- Added comprehensive integration test in [tests/mailer.test.js](./tests/mailer.test.js) covering `401`, `403 FORBIDDEN`, `403 CSRF_FAILED`, `400 RECIPIENT_LOCKED`, `200` success with `globalEmailEnabled: false`, `502` secret-redacted failure, and `429` rate limiting.
- Updated [PROJECT_STATUS.md](./PROJECT_STATUS.md), [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (**D-011**), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), and [SECURITY_AUDIT.md](./SECURITY_AUDIT.md). **No real test email has been sent yet.**

## [1.1.7] - 2026-12-20
### Brevo Transactional Integration Hardening & `EMAIL_ENABLED` Kill-Switch
- Independently verified live DNS for `notify.kiranabook.online` (`brevo-code` TXT, `brevo1`/`brevo2` DKIM CNAMEs live; Zoho MX & parent `_dmarc.kiranabook.online` untouched; DMARC inherited cleanly via `adkim=r`).
- Added `EMAIL_ENABLED=false` kill-switch across [config.js](./src/config.js), [mailer.js](./src/services/mailer.js), [render.yaml](./render.yaml), and [.env.example](./.env.example) so production remains safely in `outbox_audit_mode` even after `BREVO_API_KEY` is added.
- Hardened [mailer.js](./src/services/mailer.js) with `FROM_EMAIL`/recipient validation, secret redaction (`redactSecrets`), Brevo `messageId` extraction, `Accept: application/json`, and concise non-secret error logging; wired `replyTo: config.supportEmail` and `messageId` metadata in [reminders.js](./src/services/reminders.js).
- Added [tests/mailer.test.js](./tests/mailer.test.js) covering Brevo success, invalid `.local` sender rejection, HTTP `401`/`429`/`500` & network timeout failure redaction, `EMAIL_ENABLED=false` fallback, and `dispatchPacketReminder()` audit logging.
- Updated [PROJECT_STATUS.md](./PROJECT_STATUS.md), [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (**D-010**), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md).

## [1.1.6] - 2026-12-20
### Email Authentication Decision (`D-009`) & Reply-To Support
- Verified read-only public DNS baseline of `kiranabook.online` (Zoho Mail MX/SPF/DKIM + `p=quarantine; adkim=r; aspf=r;` DMARC; `notify.kiranabook.online` unused).
- Selected **Brevo Free Plan (Shared IP) + `notify.kiranabook.online` subdomain** for strictly transactional beta emails while keeping `outbox_audit_mode` active until DNS authentication and real inbox delivery tests pass (rejected `@gmail.com`, `gajrakkha.vercel.app`, and Dedicated IP).
- Added optional sanitized `replyTo` handling (`resolveReplyToAddress`) in [mailer.js](./src/services/mailer.js) so replies to subdomain notifications route cleanly to `SUPPORT_EMAIL`.
- Updated [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (**D-009**), [PROJECT_STATUS.md](./PROJECT_STATUS.md), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), and [SECURITY_AUDIT.md](./SECURITY_AUDIT.md).

## [1.1.5] - 2026-12-19
### Security/Privacy Fix & Docs Alignment
- **Fixed cross-tenant analytics leak:** Gated platform-wide `publicFunnel`, `referralSources`, and global live MRR/tx counts behind `ADMIN_EMAIL` in [config.js](./src/config.js), [analytics.js](./src/services/analytics.js), and [api.js](./src/routes/api.js); updated [app.js](./public/app.js) and verified both tenant isolation and admin access in [ui.test.js](./tests/ui.test.js).
- Updated [docs.html](./public/docs.html), [.env.example](./.env.example), and [render.yaml](./render.yaml) with `ADMIN_EMAIL`, India GST template, Manual Sharing Mode, and Brevo single-sender ₹0 email guidance.
- Recorded decision **D-008** in [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) and updated [SECURITY_AUDIT.md](./SECURITY_AUDIT.md).

## [1.1.4] - 2026-12-19
### Conversion Accuracy, India Onboarding, Attribution & Founder Governance
- Added **India GST & Monthly Bookkeeping Kit** (`tpl_india_gst_monthly`) preset template in [database.js](./src/db/database.js).
- Added end-to-end `?ref=` attribution with strict `sanitizeRefTag()` allowlisting (`[a-z0-9_-]{1,40}`): `seo_page_view` tracking in [landing.js](./public/landing.js), link propagation to `/app?mode=register&ref=...`, capture on `POST /api/auth/register` in [api.js](./src/routes/api.js), and `referralSources` breakdown in [analytics.js](./src/services/analytics.js) & the dashboard Analytics tab.
- Fixed inaccurate Free Starter badge on [landing.html](./public/landing.html) (`3 Active Free • Unlimited on Solo+`), aligned beta sharing copy honestly across SEO pages, and added `canonical`, Open Graph (`og:*`), and Twitter meta tags for rich WhatsApp/LinkedIn link previews.
- Created [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), and [OWNER_ACTIONS.md](./OWNER_ACTIONS.md); updated [PROJECT_STATUS.md](./PROJECT_STATUS.md) and [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) (cleared stale Turso/Render blocker).

## [1.1.3] - 2026-12-19
### UI/UX Polish, Error Handling & Accessibility
- Added shared zero-dependency [ui.js](./public/ui.js) (`window.ChaseUI`) for toast notifications above modals (`z-index: 100`), 8-state button transitions with spinner & width locking, `friendlyHttpError()` mapping (offline, timeout, 400–500+), `httpRequest()` timeout/offline guard, `uploadWithProgress()` (real XHR progress), inline form validation, clipboard fallback, and accessible modal lifecycle (fade/slide, scroll lock, `Escape`/backdrop close, focus restoration).
- Upgraded [styles.css](./public/styles.css), [app.html](./public/app.html), [app.js](./public/app.js), [portal.html](./public/portal.html), [portal.js](./public/portal.js), and all public HTML pages with design tokens, `prefers-reduced-motion`, `:focus-visible`, `@media (hover: hover)`, mobile touch targets (`>=42px`), `.skip-link` landmarks, ARIA tabs/labels, skeleton loaders, Retry recovery views, and non-color feedback prefixes.
- Added automated UI/UX & CSP regression suite in [ui.test.js](./tests/ui.test.js) (`9/9` total tests passing).
- Added [UI_UX_AUDIT.md](./UI_UX_AUDIT.md), [UI_UX_IMPLEMENTATION.md](./UI_UX_IMPLEMENTATION.md), and [UI_UX_TEST_REPORT.md](./UI_UX_TEST_REPORT.md).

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

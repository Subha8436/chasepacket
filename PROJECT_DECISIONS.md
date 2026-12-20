# Project Decisions Log — ChasePacket

**Operator:** Autonomous AI Founder / Technical Lead  
**Last Updated:** 2026-12-19

Every material product, architecture, pricing, and growth decision is recorded here with options considered and reasoning.

---

## D-001: Select ChasePacket Over Standalone Invoice Reminders
- **Status:** Decided & Implemented (`6b51218`)
- **Alternatives:** Standalone invoice reminder SaaS vs. multi-workflow client document collection, sign-off, and chasing SaaS.
- **Decision:** Build **ChasePacket** (password-free client document collection + item-level approval/revision + expiring doc tracking + deposit link tracking).
- **Why:** Higher recurring pain and switching cost across accounting, agencies, and compliance; differentiates on zero-login mobile flow and flat pricing vs. Content Snare caps and FileInvite enterprise pricing.

## D-002: Zero-Budget Hosting & Persistent Storage Stack
- **Status:** Decided, Deployed & Verified (`42989e4`)
- **Alternatives:** (a) Render ephemeral SQLite + local disk (rejected — data loss on restart), (b) Paid VPS/S3 (rejected — violates ₹0 budget), (c) Render Free Web Service + Turso HTTP (`libSQL`) + `db_blob` storage.
- **Decision:** Render Free + Turso Free (`5 GB`) + `STORAGE_DRIVER=db_blob`.
- **Why:** Verified overnight persistence across Render sleep/restart with zero credit card and zero monthly cost.

## D-003: Zero-Dependency Vanilla HTML/CSS/JS Frontend + Strict CSP
- **Status:** Decided & Upgraded (`181d4aa`)
- **Alternatives:** React/Vite/Tailwind build pipeline vs. existing vanilla HTML/CSS/JS + shared `public/ui.js` helper.
- **Decision:** Keep zero-dependency vanilla stack with `script-src 'self'` CSP.
- **Why:** Fast cold-start on Render Free, zero npm supply-chain/build overhead, maintainable from Android/Termux, and clean automated testability via `node --test`.

## D-004: Best ₹0 Transactional Email Provider = Brevo Free Tier
- **Status:** Decided — Blocked on Owner Account/API Key (`OWNER_ACTIONS.md`)
- **Alternatives:**
  - *Resend:* Free 3,000/mo, **but** requires owning & verifying a custom domain (DNS TXT/DKIM) to email arbitrary client addresses.
  - *Brevo:* Free **300 emails/day** (~9,000/mo) and allows verifying a **single sender email address** (no custom domain purchase required for beta).
  - *Gmail SMTP App Password:* Brittle, strict anti-bulk limits, risks personal inbox reputation.
- **Decision:** Select **Brevo** (`BREVO_API_KEY` + verified `FROM_EMAIL`) for ₹0 beta email activation while keeping Resend/SMTP adapters ready for post-revenue custom domain migration.
- **Why:** Only genuinely ₹0 option that delivers real emails to external beta testers without buying a domain.

## D-005: Target Pricing & Beta Cap Honesty
- **Status:** Decided & Enforced (`013e10e`, `1.1.4`)
- **Decision:** Free Starter = **3 active packets** (`maxActivePackets: 3`, $0). Solo = **$29/mo** (unlimited active packets, PIN lock, auto-reminders). Studio = **$59/mo**. Firm = **$119/mo**.
- **Why:** Updated misleading badge copy on `landing.html` and outreach messages so every public claim matches the live server config exactly.

## D-006: Add India GST & Monthly Bookkeeping Preset + End-to-End `?ref=` Attribution
- **Status:** Decided & Implemented (`1.1.4`)
- **Decision:** Added `tpl_india_gst_monthly` preset template alongside US W-9 presets; added `seo_page_view` tracking, Open Graph/canonical tags, and end-to-end `?ref=` propagation (`landing.js` → `/app?mode=register&ref=...` → `POST /api/auth/register` → `referralSources` in analytics).
- **Why:** All 5 researched beta prospects are Indian CA/bookkeeping or web agency businesses. Without `tpl_india_gst_monthly` they only saw US W-9 terminology, and without `?ref=` attribution we could not measure which prospect email or social channel actually converts.

## D-007: Live Payments Stay Disabled During Beta Until Legal/Merchant Verification
- **Status:** Decided
- **Decision:** Keep `BILLING_MODE=disabled` (or `sandbox` for testing) in production until first beta feedback validates willingness to pay and owner completes merchant KYC (Dodo Payments / Razorpay) plus human legal/CA review of GST/RBI disclosures.
- **Why:** Prevents premature friction, compliance risk, and fake/unreconciled revenue claims.

## D-008: Gate Platform-Wide Analytics & Prospect Attribution Behind `ADMIN_EMAIL`
- **Status:** Decided & Implemented (`1.1.5`)
- **Problem Found:** Live security/privacy audit revealed `GET /api/analytics/summary` returned `publicFunnel`, `referralSources` (which include prospect tags like `beta_sidhi`), and global `liveSucceededTransactions` to **every** logged-in workspace.
- **Decision:** Gate platform-wide metrics behind `ADMIN_EMAIL` (`includePlatformMetrics = true` only when authenticated user email matches `ADMIN_EMAIL`). All other workspaces receive `{}` / `0` for platform metrics while keeping their own workspace packet/event stats intact.
- **Why:** Prevents leaking prospect identities or business revenue figures to beta customers before onboarding them.

## D-009: Brevo Free + `notify.kiranabook.online` Subdomain (Supersedes Gmail Single-Sender Guidance in D-004)
- **Status:** Decided — Pending Owner DNS Verification & Delivery Test (`outbox_audit_mode` remains active until verified)
- **Verified Current Baseline (Read-Only Public DNS Lookup, 2026-12-20):**
  - `kiranabook.online` MX → `mx.zoho.in` (10), `mx2.zoho.in` (20), `mx3.zoho.in` (50) — Zoho Mail active.
  - `kiranabook.online` TXT → `zoho-verification=zb52575139.zmverify.zoho.in`, `google-site-verification=...`, `v=spf1 include:zoho.in ~all`.
  - `zmail._domainkey.kiranabook.online` → active Zoho RSA DKIM key.
  - `_dmarc.kiranabook.online` → `v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;`.
  - `notify.kiranabook.online` → `ENOTFOUND` (unused, zero conflict with website or Zoho Mail).
- **Options Rejected:**
  1. *Gmail sender addresses in Brevo:* Fail DMARC/DKIM alignment on free domains; trigger Brevo DKIM/DMARC warnings and Gmail/Yahoo spam filtering or rejection.
  2. *`gajrakkha.vercel.app`:* Belongs to another project; unauthenticated; strictly prohibited.
  3. *Brevo Paid Plan / Dedicated IP:* Unnecessary and violates ₹0 mandate. Dedicated IPs require ~100k+/mo consistent volume and weeks of warm-up; Brevo's pre-warmed **Shared IP** is superior for low-volume beta SaaS.
  4. *Purely manual sharing forever:* Avoids KiranaBook brand crossover, **but** prevents testing real transactional email delivery, revision alerts, and automated reminders (the core Solo `$29/mo` differentiator).
- **Decision:** Authenticate dedicated subdomain **`notify.kiranabook.online`** on **Brevo Free Plan (300 emails/day, retry queue up to 1,000, HTTP API, shared pre-warmed IP, ₹0)** using `From: ChasePacket <chasepacket@notify.kiranabook.online>` and `Reply-To` pointing to a monitored mailbox (`SUPPORT_EMAIL`).
  - Keep **`outbox_audit_mode` active in Render** and **keep manual WhatsApp/email sharing as primary beta outreach** until: (a) Brevo shows green DKIM & DMARC verification on `notify.kiranabook.online`, (b) `BREVO_API_KEY` + `FROM_EMAIL` + `SUPPORT_EMAIL` are configured securely in Render, and (c) a controlled test email passes `SPF/DKIM/DMARC = PASS` in a real inbox (not Spam).
  - Strictly **transactional notifications only** (zero cold outreach, zero bulk marketing) to protect `kiranabook.online` organizational reputation.
  - Purchase a dedicated ChasePacket domain after first revenue (1–2 paying customers) to remove KiranaBook brand crossover completely.
- **Technical Caveat:** Brevo Free appends a small `"Sent with Brevo"` footer; acceptable for zero-budget beta.
- **Code Prep (`1.1.6`):** Added optional sanitized `replyTo` support (`resolveReplyToAddress`) in [mailer.js](./src/services/mailer.js) so client replies to `chasepacket@notify.kiranabook.online` route to a monitored `SUPPORT_EMAIL` instead of bouncing.

## D-010: Brevo Sender Registration, DMARC Inheritance & `EMAIL_ENABLED=false` Kill-Switch
- **Status:** Decided & Implemented (`1.1.7`)
- **Verified Live DNS (`2026-12-20`):** `TXT notify.kiranabook.online` (`brevo-code:...`), `CNAME brevo1._domainkey.notify.kiranabook.online`, and `CNAME brevo2._domainkey.notify.kiranabook.online` are live and resolving; Zoho MX (`mx/mx2/mx3.zoho.in`) and parent `_dmarc.kiranabook.online` (`p=quarantine; adkim=r; aspf=r;`) are untouched. `_dmarc.notify.kiranabook.online` returns `ENOTFOUND` — Brevo passed DMARC via RFC 7489 parent-domain inheritance (`adkim=r` relaxed alignment passes for subdomain DKIM). No extra GoDaddy edit needed.
- **Sender Identity Decision:** Register **`chasepacket@notify.kiranabook.online`** (Display Name: `ChasePacket`) inside Brevo **Senders**. Because the domain is already authenticated, Brevo auto-verifies the sender without requiring a 6-digit inbox code (so no MX record or mailbox on `notify.kiranabook.online` is required). Set `SUPPORT_EMAIL=info@kiranabook.online` so client replies arrive in the monitored Zoho mailbox via `Reply-To`.
- **Kill-Switch Decision:** Added `EMAIL_ENABLED=false` in `src/config.js`, `src/services/mailer.js`, and `render.yaml` so adding `BREVO_API_KEY` to Render does **not** automatically enable outbound customer email until a controlled test to the owner's own inbox passes.
- **Hardening Added:** `FROM_EMAIL`/recipient validation, `redactSecrets()` on error strings, `messageId` capture, structured non-secret `console.warn` logs on HTTP/network failure, and zero-network unit tests (`tests/mailer.test.js`).

## D-011: Admin-Only Controlled Email-Test Endpoint (`POST /api/admin/email-test`)
- **Status:** Decided & Implemented (`1.1.8`) — **Test Email NOT Yet Sent**
- **Decision:** Provide a dedicated `POST /api/admin/email-test` endpoint calling `sendControlledTestEmail({ config })` instead of flipping `EMAIL_ENABLED=true` globally for testing.
- **Security Controls:** Requires authenticated session (`401`), timing-safe `X-CSRF-Token` (`403 CSRF_FAILED`), exact `ADMIN_EMAIL` match (`403 FORBIDDEN`), strict sliding rate limit (`3 / 15m` per user and global → `429 RATE_LIMITED`), rejects any caller-supplied `to`/`recipient`/`email` (`400 RECIPIENT_LOCKED`), overrides `emailEnabled: true` only inside a local config clone, records a non-secret `admin_email_test` audit event, and leaves global `/health` (`outbox_audit_mode`) untouched.
- **Why:** Verifies Render → Brevo API key + verified sender + `Reply-To` + Zoho `SPF/DKIM/DMARC` end-to-end with zero risk of activating customer notifications, invitations, or reminders prematurely.

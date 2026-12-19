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

# Project Status — ChasePacket

**Last Updated:** 2026-12-20  
**Public URL:** `https://chasepacket.onrender.com/`  
**Current Focus:** Beta Conversion Readiness, Verified ₹0 Transactional Email (`notify.kiranabook.online` via Brevo Free), First 5 Beta Businesses  
**Budget Spent:** ₹0

---

## 1. Completed and Verified
- **Live Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage verified across overnight sleep/restart (`42989e4`). Live `/health` checked `2026-12-20`: `200 OK`, `emailProvider: "outbox_audit_mode"`, `billingMode: "disabled"`.
- **Read-Only DNS Audit of `kiranabook.online` (`2026-12-20`):** Verified Zoho Mail MX (`mx/mx2/mx3.zoho.in`), root SPF (`v=spf1 include:zoho.in ~all`), Zoho DKIM (`zmail._domainkey`), and parent DMARC (`v=DMARC1; p=quarantine; adkim=r; aspf=r;`). Confirmed `notify.kiranabook.online` is unused (`ENOTFOUND`).
- **UI/UX Polish & Accessibility (`181d4aa`):** Shared zero-dependency `public/ui.js`, design tokens, 8-state button transitions, fixed toast stack above modals (`z-index: 100`), real XHR `%` upload progress bar, `novalidate` inline validation, ARIA landmarks/tabs/modals, `prefers-reduced-motion`, and CSP compliance (`tests/ui.test.js`).
- **Cross-Tenant Analytics Isolation (`872655f`):** Platform-wide `publicFunnel`, `referralSources`, and global live MRR gated strictly behind `ADMIN_EMAIL`.
- **Automated Test Suite & CI:** `npm test` green (`tests/chasepacket.test.js` + `tests/ui.test.js`).
- **Manual Sharing Workflow:** Honest **Manual Sharing Mode** banner when `emailProvider === 'outbox_audit_mode'`, Copy Portal Link, Copy Share Message, Share on WhatsApp, Open in Email (`mailto:`).
- **Brevo `replyTo` Safety Prep (`1.1.6`):** Added optional sanitized `replyTo` support in `src/services/mailer.js` (`outbox_audit_mode` remains active until domain auth & delivery test pass).
- **Founder Operating Docs:** [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (see **D-009**), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md).

## 2. Implemented (Pending Live Verification)
- **India GST & Monthly Bookkeeping Preset (`tpl_india_gst_monthly`)** & **end-to-end `?ref=` attribution** (live on `70be51d`, gated by `ADMIN_EMAIL` on `872655f`).
- **Accurate Landing & SEO Copy + Rich Link Previews** (`canonical`, `og:*`, `twitter:card`).
- **Optional `replyTo` header in `src/services/mailer.js`** (`1.1.6`).

## 3. In Progress
- Waiting for **EXP-04** baseline once beta traffic starts; keeping `outbox_audit_mode` active until `notify.kiranabook.online` passes Brevo DKIM/DMARC + real inbox delivery test.

## 4. Blocked by Owner Action (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Brevo Domain Record Retrieval (Next Physical Action):** Add `notify.kiranabook.online` in Brevo → **Settings → Senders, Domains & IPs → Domains** (do not touch GoDaddy or Zoho yet; do not use `gajrakkha.vercel.app`).
2. **GoDaddy Subdomain DNS Addition** (only after reviewing Brevo's exact generated records — root Zoho MX/SPF/DKIM/DMARC remain untouched).
3. **Physical Android device smoke check** (in progress separately).
4. **Outreach send authorization** for the 5 researched Indian beta businesses (0 messages sent).
5. **Deferred post-beta:** Dedicated `chasepacket.*` domain, payment merchant KYC (Dodo/Razorpay), and human legal/CA review of DPDP/GST/RBI draft notices.

## 5. Live Actual Metrics (Zero Fabricated Numbers)
- **Qualified Prospects Researched:** `5` (+ 1 reserve)
- **Outreach Messages Sent:** `0`
- **Demo Requests:** `0`
- **Real Beta Registrations:** `0`
- **Activated Workspaces:** `0`
- **Completed Client Packets:** `0`
- **Paying Customers / Live MRR:** `0 / $0`

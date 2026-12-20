# Project Status — ChasePacket

**Last Updated:** 2026-12-20  
**Public URL:** `https://chasepacket.onrender.com/`  
**Current Focus:** Beta Conversion Readiness, Verified ₹0 Transactional Email (`notify.kiranabook.online` via Brevo Free), First 5 Beta Businesses  
**Budget Spent:** ₹0

---

## 1. Completed and Verified
- **Live Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage verified across overnight sleep/restart (`42989e4`). Live `/health` checked `2026-12-20`: `200 OK`, `emailProvider: "outbox_audit_mode"`, `billingMode: "disabled"`.
- **Brevo Sending Subdomain DNS Verified Live (`2026-12-20`, Read-Only Check):**
  - `TXT notify.kiranabook.online` → `brevo-code:e1c86905c24dc1445441acb3a30ba503` ✅
  - `CNAME brevo1._domainkey.notify.kiranabook.online` → `b1.notify-kiranabook-online.dkim.brevo.com` ✅
  - `CNAME brevo2._domainkey.notify.kiranabook.online` → `b2.notify-kiranabook-online.dkim.brevo.com` ✅
  - Root Zoho MX (`mx/mx2/mx3.zoho.in`) & parent DMARC (`v=DMARC1; p=quarantine; adkim=r; aspf=r;`) verified untouched ✅
  - *Note:* `_dmarc.notify.kiranabook.online` returns `ENOTFOUND`; Brevo marks DMARC green via RFC 7489 parent-domain inheritance (`adkim=r` relaxed alignment passes cleanly — zero GoDaddy change needed).
- **Hardened Brevo Mailer & Kill-Switch (`v1.1.7`):** Added `EMAIL_ENABLED=false` kill-switch (`config.js`, `render.yaml`, `.env.example`), `FROM_EMAIL`/recipient validation, secret redaction (`redactSecrets`), `messageId` capture, `replyTo` routing (`info@kiranabook.online`), structured non-secret error logging, and comprehensive unit tests (`tests/mailer.test.js`).
- **UI/UX Polish & Accessibility (`181d4aa`):** Shared zero-dependency `public/ui.js`, design tokens, 8-state button transitions, fixed toast stack above modals (`z-index: 100`), real XHR `%` upload progress bar, `novalidate` inline validation, ARIA landmarks/tabs/modals, `prefers-reduced-motion`, and CSP compliance (`tests/ui.test.js`).
- **Cross-Tenant Analytics Isolation (`872655f`):** Platform-wide `publicFunnel`, `referralSources`, and global live MRR gated strictly behind `ADMIN_EMAIL`.
- **Automated Test Suite & CI:** GitHub Actions CI green on `e8dc0c2`, `872655f`, and `70be51d`.
- **Manual Sharing Workflow:** Honest **Manual Sharing Mode** banner when `emailProvider === 'outbox_audit_mode'`, Copy Portal Link, Copy Share Message, Share on WhatsApp, Open in Email (`mailto:`).
- **Founder Operating Docs:** [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (**D-009**, **D-010**), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md).

## 2. Implemented (Production Email Intentionally Disabled Pending Explicit Approval)
- **Admin-Only Controlled Email-Test Endpoint (`v1.1.8`, `POST /api/admin/email-test`):** Authenticated + CSRF-protected + strictly rate-limited (`3 / 15m` per user and global) + restricted strictly to `ADMIN_EMAIL` (`subhasish@kiranabook.online`). Rejects caller-supplied `to`/`recipient`/`email` fields (`400 RECIPIENT_LOCKED`), clones config locally via `sendControlledTestEmail()`, and leaves global `EMAIL_ENABLED=false` (`outbox_audit_mode`) **100% untouched**. **Zero test email sent yet — awaiting owner's explicit approval.**
- **Brevo transactional mailer (`src/services/mailer.js`):** Configured with `FROM_EMAIL=chasepacket@notify.kiranabook.online`, `SUPPORT_EMAIL=info@kiranabook.online`, and `BREVO_API_KEY` in Render; sender verified in Brevo. Protected by `EMAIL_ENABLED=false`.
- **India GST & Monthly Bookkeeping Preset (`tpl_india_gst_monthly`)** & **end-to-end `?ref=` attribution**.
- **Accurate Landing & SEO Copy + Rich Link Previews** (`canonical`, `og:*`, `twitter:card`).

## 3. In Progress
- Waiting for **owner's explicit approval** to trigger exactly one controlled verification email to `subhasish@kiranabook.online` via `POST /api/admin/email-test`.

## 4. Blocked by Owner Action (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Explicit approval to send 1 controlled test email** to `subhasish@kiranabook.online` (and ensure an account registered with `subhasish@kiranabook.online` exists on `https://chasepacket.onrender.com/app` so the admin check passes).
2. **Inspect Zoho inbox headers** (`SPF/DKIM/DMARC = PASS`, `Reply-To: info@kiranabook.online`) before deciding whether to flip `EMAIL_ENABLED=true`.
3. **Physical Android device smoke check** & **outreach send authorization** for the 5 researched Indian beta businesses (0 messages sent).

## 5. Live Actual Metrics (Zero Fabricated Numbers)
- **Qualified Prospects Researched:** `5` (+ 1 reserve)
- **Outreach Messages Sent:** `0`
- **Demo Requests:** `0`
- **Real Beta Registrations:** `0`
- **Activated Workspaces:** `0`
- **Completed Client Packets:** `0`
- **Paying Customers / Live MRR:** `0 / $0`

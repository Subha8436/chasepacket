# Project Status — ChasePacket

**Last Updated:** 2026-12-20  
**Public URL:** `https://chasepacket.onrender.com/`  
**Current Focus:** Beta Conversion Readiness, Verified ₹0 Transactional Email (`notify.kiranabook.online` via Brevo Free), First 5 Beta Businesses  
**Budget Spent:** ₹0

---

## 1. Completed and Verified
- **Controlled Real Email Delivery Verified (`2026-12-20`):** Single admin-only test email via Brevo (`chasepacket@notify.kiranabook.online` → `subhasish@kiranabook.online`) **arrived in the Zoho Inbox** with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, and **`header.from=notify.kiranabook.online`**. *(Global `EMAIL_ENABLED=false` remains intentionally active.)*
- **Email Trigger Audit & Activation Plan (`2026-12-20`):** Audited all 5 email triggers in [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md); identified two High-priority pre-activation guards (manual reminder cooldown + max 3 retry cap) and documented rollback (< 60s).
- **Live Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage verified across overnight sleep/restart (`42989e4`).
- **Brevo Sending Subdomain DNS Verified Live (`2026-12-20`, Read-Only Check):**
  - `TXT notify.kiranabook.online` → `brevo-code:e1c86905c24dc1445441acb3a30ba503` ✅
  - `CNAME brevo1._domainkey.notify.kiranabook.online` → `b1.notify-kiranabook-online.dkim.brevo.com` ✅
  - `CNAME brevo2._domainkey.notify.kiranabook.online` → `b2.notify-kiranabook-online.dkim.brevo.com` ✅
  - Root Zoho MX (`mx/mx2/mx3.zoho.in`) & parent DMARC (`v=DMARC1; p=quarantine; adkim=r; aspf=r;`) verified untouched ✅
  - *Note:* `_dmarc.notify.kiranabook.online` returns `ENOTFOUND`; Brevo marks DMARC green via RFC 7489 parent-domain inheritance (`adkim=r` relaxed alignment passes cleanly — zero GoDaddy change needed).
- **Hardened Brevo Mailer, Kill-Switch & Admin Test UI (`v1.1.7`–`v1.1.8`, `0c4e4eb`):** `EMAIL_ENABLED=false` kill-switch, secret redaction, `messageId` capture, `replyTo` routing (`info@kiranabook.online`), locked `POST /api/admin/email-test`, and 1-tap admin-only Android UI button.
- **UI/UX Polish & Accessibility (`181d4aa`):** Shared zero-dependency `public/ui.js`, design tokens, 8-state button transitions, fixed toast stack above modals (`z-index: 100`), real XHR `%` upload progress bar, `novalidate` inline validation, ARIA landmarks/tabs/modals, `prefers-reduced-motion`, and CSP compliance (`tests/ui.test.js`).
- **Cross-Tenant Analytics Isolation (`872655f`):** Platform-wide `publicFunnel`, `referralSources`, and global live MRR gated strictly behind `ADMIN_EMAIL`.
- **Automated Test Suite & CI:** `npm test` `17/17` passing; GitHub Actions CI green on `0c4e4eb`.
- **Manual Sharing Workflow:** Honest **Manual Sharing Mode** banner when `emailProvider === 'outbox_audit_mode'`, Copy Portal Link, Copy Share Message, Share on WhatsApp, Open in Email (`mailto:`).
- **Founder Operating Docs:** [PROJECT_DECISIONS.md](./PROJECT_DECISIONS.md) (**D-009**–**D-011**), [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md), [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md), [OWNER_ACTIONS.md](./OWNER_ACTIONS.md), [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md), [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md).

## 2. Implemented (Global Production Email Still Disabled — Phase B **GO**)
- **Phase A & A2 Email Hardening (`v1.2.0`–`v1.2.1`):** DB-backed 10-minute manual reminder cooldown (`429 REMINDER_COOLDOWN`), `15 / 15m` workspace burst limiter, max 3 consecutive retry cap (`next_reminder_at = NULL`), 2-minute revision-notice dedupe (`revisionNoticeSkipped: true`), `initial_invite` audit tag, **and `MAX_REMINDERS_PER_RUN = 5` FIFO scheduler batch cap** preserving deferred reminders for subsequent runs.
- **Turso Preflight Verified (`2026-12-20`):** `free / completed / NONE: 1`, `free / in_progress / NONE: 1` — zero paid-plan packets, zero due/scheduled reminders.
- **Production email (`EMAIL_ENABLED=false`):** Ready for owner to flip `EMAIL_ENABLED=true` (**Phase B: `GO`**).
- **India GST & Monthly Bookkeeping Preset (`tpl_india_gst_monthly`)** & **end-to-end `?ref=` attribution**.
- **Accurate Landing & SEO Copy + Rich Link Previews** (`canonical`, `og:*`, `twitter:card`).

## 3. In Progress
- Waiting for owner to flip `EMAIL_ENABLED=true` (**Phase B**) and run the 1-packet **Phase C** live workflow smoke test to `subhasish@kiranabook.online`.

## 4. Blocked by Owner Action (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Approve & execute Phase B (`EMAIL_ENABLED=true` in Render)** followed by Phase C 1-packet smoke test to `subhasish@kiranabook.online`.
2. **Physical Android device smoke check** & **outreach send authorization** for the 5 researched Indian beta businesses (0 messages sent).

## 5. Live Actual Metrics (Zero Fabricated Numbers)
- **Qualified Prospects Researched:** `5` (+ 1 reserve)
- **Outreach Messages Sent:** `0`
- **Demo Requests:** `0`
- **Real Beta Registrations:** `0`
- **Activated Workspaces:** `0`
- **Completed Client Packets:** `0`
- **Paying Customers / Live MRR:** `0 / $0`

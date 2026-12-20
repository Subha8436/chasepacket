# Project Status — ChasePacket

**Last Updated:** 2026-12-20  
**Public URL:** `https://chasepacket.onrender.com/`  
**Current Focus:** Beta Conversion Readiness, Verified ₹0 Transactional Email (`notify.kiranabook.online` via Brevo Free), First 5 Beta Businesses  
**Budget Spent:** ₹0

---

## 1. Completed and Verified
- **Production Email Live (`EMAIL_ENABLED=true` via Brevo Free, `2026-12-20`):** Live `/health` reports `"emailProvider": "brevo"`, `"billingMode": "disabled"`. Production packet invitation email successfully arrived in the owner's Zoho Inbox (`subhasish@kiranabook.online`). *(Exposed test packet link was contained by archiving the QA packet.)*
- **Portal Token Rotation Feature (`v1.2.2`):** Implemented tenant-scoped, authenticated, CSRF-protected, rate-limited (`5 / 15m`) `POST /api/packets/:id/rotate-token` using `crypto.randomBytes(24)` (48 hex chars), atomic update, automatic invalidation of old link & PIN unlock cookies, archived-packet lock (`409 PACKET_ARCHIVED`), non-secret `portal_token_rotated` audit event, zero automatic emails, and confirmation-protected **Rotate Portal Link** button in `#detail-modal`.
- **Controlled Real Email Delivery Verified (`2026-12-20`):** Zoho Inbox **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, **`header.from=notify.kiranabook.online`**.
- **Phase A & A2 Email Hardening (`v1.2.0`–`v1.2.1`):** 10-min manual nudge cooldown, `15/15m` workspace burst cap, max 3 retry stop, 2-min revision dedupe, `initial_invite` tag, and `MAX_REMINDERS_PER_RUN = 5` FIFO scheduler batch cap.
- **Live Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage verified across overnight sleep/restart (`42989e4`).
- **UI/UX Polish, Cross-Tenant Analytics Isolation & Automated Tests:** `public/ui.js`, A11y/CSP compliance, `ADMIN_EMAIL` gating (`872655f`), GitHub Actions CI green.

## 2. Current Production State
- **Email Provider:** `brevo` (live, `EMAIL_ENABLED=true`, transactional-only).
- **Billing Mode:** `disabled` (zero live charges).
- **QA Packet Containment:** Owner archived the exposed **Email Delivery Test** packet (`ChasePacket QA`); old token returns `404` and remains untouched. No production tokens were rotated during deployment.

## 3. First Customer Acquisition Sprint (`2026-12-20`)
- **Chosen Segment:** Small, independent Indian CA, GST & bookkeeping firms.
- **25 Verified Prospects + 15 Personalized Drafts:** Complete in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) and tracked in [GROWTH_EXPERIMENTS.md](./GROWTH_EXPERIMENTS.md).
- **5 Conversion Blockers Fixed (`v1.2.3`):** Updated onboarding default to `tpl_india_gst_monthly`, refreshed landing preview (`GST Sales & Purchase Invoices` / `PAN / Tax Certificate`), aligned `/for/bookkeepers` value prop with live email + WhatsApp, updated `cp-send-now` label, and cleared stale "email unavailable" copy in [BETA_ONBOARDING_GUIDE.md](./BETA_ONBOARDING_GUIDE.md) & [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).
- **Actual Verified Results:** `25` researched, `15` drafts ready, **`0` sent**, **`0` replies**, **`0` real signups**, **`0` real pilots**, **`0 / $0` paying**.

## 4. Blocked by Owner Action (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Approve & send the Top 5 personalized cold emails** (Wave 1: Sidhi, N D Savla, Taxomic, TaxKitab, Deo & Associates) from your monitored email.

## 5. Live Actual Metrics (Zero Fabricated Numbers)
- **Qualified Prospects Researched:** `5` (+ 1 reserve)
- **Outreach Messages Sent:** `0`
- **Demo Requests:** `0`
- **Real Beta Registrations:** `0`
- **Activated Workspaces:** `0`
- **Completed Client Packets:** `0`
- **Paying Customers / Live MRR:** `0 / $0`

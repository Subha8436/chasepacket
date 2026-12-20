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

## 3. In Progress / Next Focus
- Customer acquisition: ready for physical Android spot-check and owner send authorization for the 5 researched Indian beta businesses in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).

## 4. Blocked by Owner Action (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Physical Android smoke check** on `https://chasepacket.onrender.com/app`.
2. **Outreach send authorization** for the 5 researched Indian beta businesses (0 messages sent).

## 5. Live Actual Metrics (Zero Fabricated Numbers)
- **Qualified Prospects Researched:** `5` (+ 1 reserve)
- **Outreach Messages Sent:** `0`
- **Demo Requests:** `0`
- **Real Beta Registrations:** `0`
- **Activated Workspaces:** `0`
- **Completed Client Packets:** `0`
- **Paying Customers / Live MRR:** `0 / $0`

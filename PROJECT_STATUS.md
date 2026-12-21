# Project Status — ChasePacket

**Last Updated:** 2026-12-21  
**Version:** `v1.2.7`  
**Public URL:** `https://chasepacket.onrender.com/`  
**Budget Spent:** ₹0

---

## 1. Current Production State (Verified Live `2026-12-21`)
- **Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage.
- **Email Provider:** **`brevo`** (`EMAIL_ENABLED=true`, verified in Zoho Inbox: **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, **`header.from=notify.kiranabook.online`**).
- **Billing Mode:** **`disabled`** (ChasePacket subscription billing is disabled; no payment processor connected).
- **External Payment Links (Implemented Manually):** Optional external `payment_url` + client-submitted `payment_reference` (unverified self-report — **ChasePacket does not process or independently verify payments**). Automated payment verification/reconciliation is planned only.
- **Reminders:** Invite emails, revision notices, and manual nudges work on Free Starter (rate-limited). **Scheduled auto-reminders are unavailable on Free Starter beta.**
- **Safeguards Live:** `10m` manual nudge cooldown (`429 REMINDER_COOLDOWN`), `15/15m` workspace burst cap, `MAX_CONSECUTIVE_FAILURES = 3`, `2m` revision dedupe, `MAX_REMINDERS_PER_RUN = 5` FIFO batch cap, `POST /api/packets/:id/rotate-token`, admin test card hidden when live.
- **Feature Development:** **STOPPED** — `v1.2.7` is public copy consistency, `/privacy` deployment verification, documentation, and regression tests only.

## 2. Verified Actual Acquisition Metrics (`2026-12-21`)
- **25-Record Pipeline (`1 + 2 + 17 + 1 + 4 = 25`):** `1` conflicting published size (`ABMCO`: `12` vs `12+`), `2` named-partner / total `UNKNOWN` (`S U M K & Co.`, `Jigar Shah & Associates`), `17` other `UNKNOWN`, `1` high client-volume / headcount `UNKNOWN` (`Pujara & Co.`), `4` mid-sized / larger reserve (`Prakash N`, `Sidhi`, `N D Savla`, `TaxKitab`).
- **Confirmed 1–15 firms:** **`0`** *(discovery candidates only until resolved)*
- **Complete, current personalized discovery drafts ready:** **`5`**
- **External outreach messages sent / Replies / Signups / Real pilots / Paying / Revenue:** **`0 / 0 / 0 / 0 / 0 / ₹0`**

## 3. Remaining Owner & Legal Blockers (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Qualified Indian Legal / DPDP Act 2023 & CA Review** before accepting real client financial documents.
2. **Wave 1 synthetic-data-only discovery outreach decision** (`5` drafts in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md)).

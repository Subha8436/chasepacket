# Project Status — ChasePacket

**Last Updated:** 2026-12-20  
**Public URL:** `https://chasepacket.onrender.com/`  
**Budget Spent:** ₹0

---

## 1. Current Production State (Verified Live `2026-12-20`)
- **Hosting & Persistence:** Render Free + Turso HTTP (`turso_http`) + `db_blob` storage (restart persistence verified in `42989e4`).
- **Email Provider:** **`brevo`** (`EMAIL_ENABLED=true`, live & verified in Zoho Inbox with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, **`header.from=notify.kiranabook.online`**).
- **Billing Mode:** **`disabled`** (no payment processor connected; paid checkout buttons disabled in UI).
- **Email & Link Security Safeguards (ALL LIVE):** `10m` manual nudge cooldown (`429 REMINDER_COOLDOWN`), `15/15m` workspace burst cap, `MAX_CONSECUTIVE_FAILURES = 3` retry stop, `2m` revision dedupe, `MAX_REMINDERS_PER_RUN = 5` FIFO batch cap, `POST /api/packets/:id/rotate-token` (`v1.2.2`), admin test card hidden when live (`v1.2.4`), Manual Sharing Mode banner shown **only** on `outbox_audit_mode`.
- **QA Packet Note:** Owner archived the exposed **Email Delivery Test** packet (`ChasePacket QA`); old link returns `404`. Owner QA packets are **not** counted as real customers.

## 2. Pre-Outreach Readiness Fixes (`v1.2.4`)
- Updated `/privacy` (actual providers Render/Turso/Brevo, dynamic `SUPPORT_EMAIL` injection, no invented regions/retention/certifications, synthetic-data beta notice, bearer-link warning) and `/terms` (paid checkout clearly disabled during beta, exact Free Starter limits, synthetic-data notice).
- Removed unnecessary US `W-9` references from India-focused landing/bookkeeper pages, moved `tpl_india_gst_monthly` to primary template slot, disabled paid checkout buttons when `billingMode === 'disabled'`, and removed undated third-party competitor prices.
- Hidden `#admin-email-test-card` when `emailProvider !== 'outbox_audit_mode'`.
- Requalified all **25** candidate records (moved **4 larger/mid-size firms** — Sidhi, N D Savla, TaxKitab, Pujara — to larger-firm reserve) and rewrote the Top 5 drafts (`ABMCO`, `Prakash N`, `S U M K`, `Taxomic`, `Dayanand Shetty`) as honest, question-led messages.

## 3. Verified Actual Acquisition Metrics (`2026-12-20`)
- **Candidate records listed:** `25` *(`21` small/unknown-size + `4` larger-firm reserve)*
- **Outreach drafts prepared:** `15` *(Top 5 rewritten & question-led)*
- **External outreach messages sent:** **`0`**
- **Prospect replies:** **`0`**
- **Confirmed business signups:** **`0`**
- **Real business pilots:** **`0`** *(excluding owner QA packets)*
- **Paying customers / Revenue:** **`0 / ₹0`**

## 4. Remaining Owner & Legal Blockers (See [OWNER_ACTIONS.md](./OWNER_ACTIONS.md))
1. **Qualified Indian Legal / DPDP & CA Review (Required BEFORE real client financial documents are uploaded):** Review draft `/privacy` and `/terms`, legal entity details, Grievance Officer designation, retention schedule, GST/LUT & RBI e-mandate disclosures.
2. **Wave 1 Outreach Approval (Synthetic-data beta tests only until legal review completes):** Review & decide whether to send Top 5 drafts in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).
3. **Physical Android spot-check** of `https://chasepacket.onrender.com/app` (no headless browser/phone available in this terminal).

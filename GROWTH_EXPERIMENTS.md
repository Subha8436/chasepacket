# Growth Experiments & 7-Day Acquisition Tracker — ChasePacket

**Budget:** ₹0  
**Target Segment:** Small, independent Indian CA, GST & bookkeeping firms  
**Last Updated:** 2026-12-20  
**Strict Honesty Rule:** Targets and verified actuals are tracked separately. Zero fabricated replies, signups, demos, or revenue.

---

## 1. 7-Day Sprint Targets vs. Verified Actuals

| KPI | 7-Day Target | Actual (Verified `2026-12-20`) | Status |
|---|---|---|---|
| Qualified prospects researched | `25` | **`25`** *(all verified public records)* | **MET** |
| Personalized outreach drafts ready | `15` | **`15`** *(in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md))* | **MET** |
| Owner-approved outreach attempts sent | `10` | **`0`** *(awaiting owner approval)* | **Blocked (Owner)** |
| Meaningful prospect conversations | `3` | **`0`** | Pending sends |
| Real demo requests | `2` | **`0`** | Pending sends |
| Real business signups (`signup` event) | `2` | **`0`** | Pending sends |
| First real business starting a pilot (1st non-QA packet created) | `1` | **`0`** | Pending sends |
| Paying customers / Live MRR | `$0` *(billing disabled during beta)* | **`0 / $0`** | Intentionally disabled |

---

## 2. Daily 7-Day Execution Plan (₹0)

| Day | Focus | Measurable Action | Success Gate |
|---|---|---|---|
| **Day 1** | Owner Approval & Wave 1 | Owner approves & sends Top 5 emails (#1–#5: Sidhi, N D Savla, Taxomic, TaxKitab, Deo & Associates) from monitored email. | 5 sent logged in tracker |
| **Day 2** | Wave 2 + Inbound | Send next 5 personalized emails (#6–#10: Prakash N, Sobhanadri, S U M K, Laxmikant, Dayanand Shetty). | 10 total sent |
| **Day 3** | Triage & Demos | Reply to any Day 1–2 responses within 4 hours; offer 40-sec demo or direct link to `India GST` template. | Log replies & objections |
| **Day 4** | Wave 3 (Optional) | If < 2 replies from Wave 1–2, send #11–#15 (ABMCO, Sudhakar, VRCO, GSCCA, Pujara). | 15 total drafts exhausted |
| **Day 5** | Polite Follow-Up | Send **one** polite follow-up (Template D) strictly to Day 1 non-responders who didn't opt out. | 1+ warm reply |
| **Day 6** | Activation Assist | Walk any signed-up firm through creating 1 real packet + verifying their client uploads 1 PDF smoothly. | 1 active real pilot |
| **Day 7** | Review & Iterate | Audit `referralSources` (admin Analytics tab), reply rate, objections, and decide whether to double down on GST firms or tweak positioning. | Sprint report updated |

---

## 3. Prospect Pipeline Tracker (All 25 Prospects)

| # | Prospect | Ref Tag | Contact Status | Reply / Objection | Demo Requested | Signup Event | 1st Real Packet |
|---|---|---|---|---|---|---|---|
| 1 | Sidhi & Associates | `beta_sidhi` | Draft ready (NOT SENT) | — | No | No | No |
| 2 | N D Savla & Associates | `beta_ndsavla` | Draft ready (NOT SENT) | — | No | No | No |
| 3 | Taxomic | `beta_taxomic` | Draft ready (NOT SENT) | — | No | No | No |
| 4 | TaxKitab | `beta_taxkitab` | Draft ready (NOT SENT) | — | No | No | No |
| 5 | Deo & Associates | `beta_deo` | Draft ready (NOT SENT) | — | No | No | No |
| 6 | Prakash N & Associates | `beta_prakash` | Draft ready (NOT SENT) | — | No | No | No |
| 7 | Sobhanadri & Co. | `beta_sobhanadri` | Draft ready (NOT SENT) | — | No | No | No |
| 8 | S U M K & Co. | `beta_sumk` | Draft ready (NOT SENT) | — | No | No | No |
| 9 | CA Laxmikant and Associates | `beta_laxmikant` | Draft ready (NOT SENT) | — | No | No | No |
| 10 | Dayanand Shetty & Co. | `beta_dshetty` | Draft ready (NOT SENT) | — | No | No | No |
| 11 | ABMCO | `beta_abmco` | Draft ready (NOT SENT) | — | No | No | No |
| 12 | CA Firm Sudhakar | `beta_sudhakar` | Draft ready (NOT SENT) | — | No | No | No |
| 13 | V Ramaratnam & Company (VRCO) | `beta_vrco` | Draft ready (NOT SENT) | — | No | No | No |
| 14 | Grover S & Company (GSCCA) | `beta_gscca` | Draft ready (NOT SENT) | — | No | No | No |
| 15 | Pujara & Co. | `beta_pujara` | Draft ready (NOT SENT) | — | No | No | No |
| 16–25 | Remaining 10 verified CA firms | `beta_*` | Researched (reserve) | — | No | No | No |

*(Reserve firms #16–#25: VAA and Company, K M Khanekar & Co., Ehtesham & Co., K.G. Maniyar & Co., Radhakrishnan S & Co., C.S. Hariharan & Co. LLP, S. Daryani & Associates, CA Atul Mangal & Co., Jigar Shah & Associates, CA Shyam Bhatia & Co.)*

---

## 4. Active Experiments & Attribution
- **EXP-01 (Direct Email Wave 1–3):** Tracked via `?ref=beta_*` on `/for/bookkeepers` → `sessionStorage` → `/app?mode=register&ref=beta_*` → `ADMIN_EMAIL` Analytics → **Referral Sources**.
- **EXP-02 (Website Conversion Fixes — Shipped `v1.2.3`):** Fixed 5 conversion blockers (defaulted onboarding modal to `tpl_india_gst_monthly`, updated landing preview from US W-9/COI to GST invoices/PAN/W-9, added live-email + WhatsApp subtitle on `/for/bookkeepers`, clarified invite+WhatsApp checkbox label, updated stale "email off" copy in `BETA_ONBOARDING_GUIDE.md` & `OUTREACH_CAMPAIGN.md`).
- **EXP-03 (Powered-By Portal Loop):** Tracks `portal_referral_click` (`/?ref=portal`) once first real client packets complete.

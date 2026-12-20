# Owner Actions Queue — ChasePacket

**Policy:** One highest-priority action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Single Highest-Priority Owner Action (Before Real Client Financial Docs)
**Complete Qualified Indian Legal / DPDP Review of `/privacy` and `/terms` — OR Approve Synthetic-Data-Only Wave 1 Feedback Outreach**

- **For real client financial documents (MANDATORY BLOCKER):** Have a qualified Indian lawyer / Data Protection advisor & CA review:
  1. `https://chasepacket.onrender.com/privacy` — legal entity name, registered address, Grievance Officer contact (`SUPPORT_EMAIL`), actual Render/Turso/Brevo data flow, hosting regions & formal retention schedule (India DPDP Act, 2023).
  2. `https://chasepacket.onrender.com/terms` — liability terms, electronic sign-off disclaimer (IT Act, 2000), and future GST/LUT + RBI e-mandate rules before enabling paid billing.
- **For early product feedback ONLY (using synthetic test data):** Review the 5 requalified, question-led drafts in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) (`ABMCO`, `Prakash N & Associates`, `S U M K & Co.`, `Taxomic`, `Dayanand Shetty & Co.`) and send manually from your monitored email **only if you approve**.

*(All drafts explicitly advise prospects to test with synthetic data only during beta.)*

---

## Completed Milestones
- ✅ Render Free + Turso HTTP (`turso_http`) + `db_blob` persistence live.
- ✅ Brevo sending subdomain `notify.kiranabook.online` verified (`SPF/DKIM/DMARC: PASS`), **`EMAIL_ENABLED=true` live (`brevo`)**, **`billingMode: "disabled"`**.
- ✅ Email hardening (`v1.2.0`–`v1.2.1`) + **Portal Token Rotation (`v1.2.2`)** + Pre-Outreach Trust & Requalification Audit (`v1.2.4`).
- ✅ Exposed QA packet archived by owner (`404` on old link, history intact).

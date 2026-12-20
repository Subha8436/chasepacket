# Owner Actions Queue — ChasePacket

**Policy:** Do **one** physical action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Completed Setup Steps
- ✅ `notify.kiranabook.online` authenticated in Brevo & verified via public DNS (`brevo-code`, `brevo1`/`brevo2` DKIM CNAMEs; Zoho MX/DMARC untouched).
- ✅ Sender `chasepacket@notify.kiranabook.online` shows **Verified** in Brevo.
- ✅ Render environment variables saved (`EMAIL_ENABLED=false`, `FROM_EMAIL`, `SUPPORT_EMAIL`, `BREVO_API_KEY`, `ADMIN_EMAIL=subhasish@kiranabook.online`).

---

## Next Single Physical Action (1 Minute — Explicit Approval Gate)
**Ensure your admin account exists & approve sending exactly ONE test email to `subhasish@kiranabook.online`.**

1. If you have **not** already created a workspace account on `https://chasepacket.onrender.com/app` using **`subhasish@kiranabook.online`**, register one there now (or skip if it already exists).
2. Reply here with **`approved to send 1 test email`** (do **not** paste your password or API key).
3. Wait for me to guide you through triggering the single authenticated test to `subhasish@kiranabook.online` (or opening Zoho Mail to verify `SPF/DKIM/DMARC = PASS` and `Reply-To: info@kiranabook.online`). Global `EMAIL_ENABLED=false` stays **unchanged** throughout.

---

## Queued Later (Do NOT Do Yet)
1. Inspect test email headers in Zoho Mail (`SPF = PASS`, `DKIM = PASS`, `DMARC = PASS`, inbox placement, `Reply-To: info@kiranabook.online`).
2. Only **after** the test passes, decide whether to flip `EMAIL_ENABLED=true`.
3. Physical Android smoke check (`https://chasepacket.onrender.com/app`).
4. Outreach send authorization for the 5 researched Indian beta businesses in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).

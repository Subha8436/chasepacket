# Owner Actions Queue — ChasePacket

**Policy:** Do **one** physical action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Completed Verification Milestones
- ✅ `notify.kiranabook.online` authenticated in Brevo & live DNS verified (Zoho MX/DMARC untouched).
- ✅ Sender `chasepacket@notify.kiranabook.online` **Verified** in Brevo.
- ✅ Render environment variables saved (`EMAIL_ENABLED=false`, `FROM_EMAIL`, `SUPPORT_EMAIL`, `BREVO_API_KEY`, `ADMIN_EMAIL=subhasish@kiranabook.online`).
- ✅ **Controlled Test Email PASSED (`2026-12-20`):** Arrived in Zoho Inbox (`subhasish@kiranabook.online`) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, and **`header.from=notify.kiranabook.online`**. *(Global `EMAIL_ENABLED=false` remains active.)*

---

## Next Action (Waiting for Owner Approval — No Render Change Yet)
**Review [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md) and confirm whether I should implement the 2 High-priority safety guards first** (10-minute manual reminder cooldown + max 3 retry cap + 2-minute revision-notice dedupe — all while keeping `EMAIL_ENABLED=false`).

- **No Render or GoDaddy change is needed right now.**
- Only **after** those guards are deployed and verified will I ask you to flip `EMAIL_ENABLED=true` and run the Phase C smoke test to your own Zoho inbox.

## Queued Later (Do NOT Do Yet)
1. Enable `EMAIL_ENABLED=true` in Render (Phase B of [EMAIL_ACTIVATION_PLAN.md](./EMAIL_ACTIVATION_PLAN.md)).
2. Physical Android smoke check (`https://chasepacket.onrender.com/app`).
3. Outreach send authorization for the 5 researched Indian beta businesses in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).

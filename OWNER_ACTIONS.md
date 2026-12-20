# Owner Actions Queue — ChasePacket

**Policy:** Do **one** physical action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Completed Milestones
- ✅ `notify.kiranabook.online` authenticated in Brevo & verified via DNS (Zoho MX/DMARC untouched).
- ✅ Sender `chasepacket@notify.kiranabook.online` **Verified** in Brevo.
- ✅ Controlled test email arrived in Zoho Inbox (`subhasish@kiranabook.online`) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, **`header.from=notify.kiranabook.online`**.
- ✅ **Phase A Pre-Activation Hardening (`v1.2.0`):** 10-min manual reminder cooldown, `15/15m` workspace burst limiter, max 3 retry cap, 2-min revision dedupe, and `initial_invite` audit tagging implemented and tested.

---

## Next Single Physical Action (Phase B — Enable `EMAIL_ENABLED=true` Only When Ready)
**In Render Dashboard → `chasepacket` → Environment:**
1. Change **`EMAIL_ENABLED`** from `false` to **`true`** and tap **Save Changes**.
2. Wait ~60 seconds, then reply **`enabled`**.
3. I will confirm `/health` switches to `"emailProvider": "brevo"`, and then guide you through one **Phase C** live smoke test packet sent **strictly to your own `subhasish@kiranabook.online` inbox**.

*(Emergency rollback anytime: flip `EMAIL_ENABLED` back to `false` in Render — takes < 60s.)*

## Queued After Phase C
1. Physical Android smoke check (`https://chasepacket.onrender.com/app`).
2. Outreach send authorization for the 5 researched Indian beta businesses in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).

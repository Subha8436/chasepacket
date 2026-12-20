# Owner Actions Queue — ChasePacket

**Policy:** Do **one** physical action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Completed Milestones
- ✅ `notify.kiranabook.online` authenticated in Brevo & live DNS verified (Zoho MX/DMARC untouched).
- ✅ Sender `chasepacket@notify.kiranabook.online` **Verified** in Brevo.
- ✅ Controlled test email & production packet invitation arrived in Zoho Inbox (`subhasish@kiranabook.online`) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**.
- ✅ Global **`EMAIL_ENABLED=true`** live (`emailProvider: "brevo"`, `billingMode: "disabled"`).
- ✅ Phase A & A2 email hardening (`v1.2.0`–`v1.2.1`) and permanent **Portal Token Rotation (`v1.2.2`)** deployed.
- ✅ Exposed QA packet (**Email Delivery Test**) archived by owner — old link immediately returns `404` with audit history intact.

---

## Next Single Physical Action (Optional Beta Launch Step)
**Physical Android check & beta outreach decision:**
1. Open `https://chasepacket.onrender.com/app` on Android Chrome and confirm everything feels clean and responsive (no sideways scroll, inline errors work, new **Rotate Portal Link** button appears on active packets inside **Review**).
2. Review the 5 personalized drafts in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) and decide which ones you authorize sending to start onboarding the first 5 beta businesses.

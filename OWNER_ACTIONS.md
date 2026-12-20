# Owner Actions Queue — ChasePacket

**Policy:** Do **one** physical action at a time. **Zero purchases. Never paste API keys, passwords, or OTPs into chat.**

---

## Next Single Physical Action (2 Minutes, ₹0): Add the Sender Identity in Brevo
*(Because `notify.kiranabook.online` is already authenticated, Brevo automatically bypasses the 6-digit email verification code — no inbox or MX record on `notify.kiranabook.online` is needed.)*

1. Open **Brevo** (`https://app.brevo.com/`).
2. Go to **Settings → Senders, Domains & IPs → Senders**.
3. Tap **Add a sender**.
4. Enter:
   - **From name:** `ChasePacket`
   - **From email:** `chasepacket@notify.kiranabook.online`
5. Tap **Save** and confirm it shows **Verified / Authenticated** (no warning triangle).
6. Reply here once it shows verified — then I will give you the exact single Render env-var step to generate the API key and run a controlled test to your own inbox while keeping `EMAIL_ENABLED=false`.

---

## Queued After Sender Step (Do NOT Do Yet)
1. **Create Brevo API key & add Render env vars (keeping email OFF):**
   - `EMAIL_ENABLED` = `false` *(production stays safely in `outbox_audit_mode`)*
   - `BREVO_API_KEY` = *(paste directly in Render — never in chat)*
   - `FROM_EMAIL` = `chasepacket@notify.kiranabook.online`
   - `SUPPORT_EMAIL` = `info@kiranabook.online` *(routes client `Reply-To` replies to your monitored Zoho inbox)*
2. **Controlled test email** to your own inbox verifying `SPF/DKIM/DMARC = PASS` and no Spam placement — **only after** this passes do we flip `EMAIL_ENABLED=true`.
3. **Physical Android smoke check** (`https://chasepacket.onrender.com/app` layout/zoom/inline errors).
4. **Outreach send authorization** for the 5 researched Indian beta businesses in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md).

## Deferred Until First Paying Revenue
- Dedicated `chasepacket.*` domain, payment merchant KYC (Dodo/Razorpay), human legal/CA review (DPDP/GST/RBI).

# Owner Actions Queue — ChasePacket

**Policy:** Only actions requiring the owner's personal account, DNS ownership, authorization, or physical device appear here. **Do one item at a time — zero purchases, zero API keys in chat.**

---

## Next Physical Action (Brevo Setup — 2 Minutes, ₹0, Safe / Read-Only on GoDaddy)
**Add `notify.kiranabook.online` inside Brevo so Brevo generates its exact DNS records.** *(Do NOT modify GoDaddy or Zoho Mail yet, and do NOT use `gajrakkha.vercel.app`.)*

1. Log in to **Brevo** (`https://app.brevo.com/`).
2. Open **Settings** (bottom-left or profile menu) → **Senders, Domains & IPs** → **Domains**.
3. Tap **Add a domain** (leave `gajrakkha.vercel.app` completely untouched).
4. Enter **`notify.kiranabook.online`** and proceed to the DNS records screen.
5. **Reply here with the exact record Types, Hosts/Names, and Values Brevo shows** *(these are public DNS records — NOT secrets; never paste API keys, passwords, or OTPs).*
6. I will verify every record against your live Zoho MX/SPF/DKIM/DMARC records before telling you which exact entries to add in GoDaddy.

---

## Queued Later (Do NOT Do Yet)
- **Step B (After I verify Brevo's generated DNS records):** Add **only** the subdomain records for `notify.kiranabook.online` in GoDaddy (root `kiranabook.online` Zoho MX/SPF/DKIM/DMARC remain 100% untouched), click **Authenticate** in Brevo, wait for green DKIM/DMARC checkmarks, then add `BREVO_API_KEY`, `FROM_EMAIL=chasepacket@notify.kiranabook.online`, and `SUPPORT_EMAIL=<monitored inbox>` in Render. *(Automated emails stay OFF in `outbox_audit_mode` until a controlled test delivery passes SPF/DKIM/DMARC in a real inbox.)*
- **Physical Android Smoke Check** *(can be done anytime — Step 1: open `https://chasepacket.onrender.com/app` on Chrome portrait, check sideways scroll, input auto-zoom, and blank-form inline errors).*
- **Outreach Send Authorization:** Review the 5 personalized drafts in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) before sending any external messages.

## Deferred Until First Paying Revenue (Not Needed Now)
- **Dedicated `chasepacket.*` Domain** (recommended after first 1–2 paying customers to remove KiranaBook brand crossover).
- **Payment Merchant KYC (Razorpay / Dodo Payments)** & **Human Legal / CA Review** (DPDP Act 2023, GST LUT, RBI e-mandate).
- **Brevo Paid Plan / Dedicated IP** (NOT needed — Brevo Free Shared IP is sufficient for beta & early growth).

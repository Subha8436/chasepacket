# Owner Actions Queue — ChasePacket

**Policy:** Only actions that genuinely require the owner's personal account, verification, authorization, or physical device appear here. **Do one item at a time — start with #1.**

---

## Action #1 (Highest Priority — 2 Minutes): Physical Android Smoke Check
- **Why you are needed:** No physical phone browser or headless Chromium exists in the terminal environment.
- **Exact steps:**
  1. Open `https://chasepacket.onrender.com/app` on your Android Chrome browser.
  2. Confirm there is no sideways scrolling, tap **Create Free Workspace** with blank fields to verify inline red messages appear, and check the **Manual Sharing Mode** banner after signing in.
  3. Create a packet, tap **Copy Portal Link** and **Share on WhatsApp**, open the `/p/<token>` link in an incognito tab, and upload one small PDF/image to confirm the live `%` progress bar works.

---

## Action #2 (Optional Before Beta Sends — 5 Minutes, ₹0): Enable Real Transactional Email via Brevo
- **Why you are needed:** Account registration/OTP and obtaining an API key cannot be done autonomously.
- **Why Brevo (instead of Resend):** Brevo's free tier (**300 emails/day, ₹0, no credit card**) allows verifying a **single existing email address** as the sender — no custom domain purchase required.
- **Exact steps:**
  1. Sign up free at `https://www.brevo.com/` and verify your single sender email (`Senders & IP → Senders`).
  2. Create an API key (`SMTP & API → API Keys`).
  3. In Render Dashboard (`chasepacket` → **Environment**), add:
     - `BREVO_API_KEY` = *(your copied key — do not paste it in chat)*
     - `FROM_EMAIL` = *(your verified sender email)*
  4. Click **Save Changes** (Render redeploys automatically). Once live, `/health` will switch from `outbox_audit_mode` to `brevo`.

---

## Action #3 (When Ready for Beta Users): Authorize Sending Outreach Messages
- **Why you are needed:** Sending external emails or social posts on your behalf requires explicit authorization.
- **Exact steps:** Review the 5 personalized drafts (all placeholders removed, all claims verified) in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md). Either reply confirming which ones you've sent or send them from your own email/LinkedIn account.

---

## Deferred Until First Paying Demand (Not Needed Now)
- **Payment Merchant KYC (Razorpay / Dodo Payments):** Wait until 1+ beta firm confirms willingness to pay.
- **Qualified Legal / CA Review:** Before accepting live commercial subscriptions, review `public/privacy.html` (DPDP Act 2023) and `public/terms.html` (GST LUT / RBI e-mandate), and configure `SUPPORT_EMAIL`.
- **Custom Domain:** Optional post-beta upgrade.

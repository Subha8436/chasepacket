# Revenue Model & Path to $1,000,000 — ChasePacket

**Currency Note:** Operational setup budget is **₹0** ($0) using free/open-source tooling. Pricing and revenue modeling are denominated in USD for global B2B SaaS buyers (with INR/international payment-link compatibility).

---

## 1. Pricing & Packaging Structure

Designed specifically to exploit the **incumbent pricing gap** (FileInvite at $825+/mo, Clinked at $77–$239/mo, Content Snare at $35–$215/mo with hated active-request caps):

| Tier | Price (Monthly) | Annual (2 mos free) | Limits & Key Value | Target Segment |
|------|-----------------|---------------------|--------------------|----------------|
| **Free Starter** | **$0/mo** | $0/yr | Up to 3 active packets, zero-login portal, manual nudges | Try-before-you-buy solo freelancers |
| **Solo** | **$29/mo** | $290/yr ($24.17/mo) | **Unlimited active packets**, automated reminder cadences, custom templates, scope sign-off | Solo bookkeepers, consultants, web designers |
| **Studio** | **$59/mo** | $590/yr ($49.17/mo) | Everything in Solo + custom brand color/logo, PIN-protected packets, document expiry alerts, deposit tracking | Small agencies, tax practices (2–5 staff) |
| **Firm** | **$119/mo** | $1,190/yr ($99.17/mo) | Everything in Studio + higher upload limits, multi-brand templates, priority support & audit exports | Accounting firms, compliance teams (5–20 staff) |

**Blended Target ARPU:** **$49/month** ($588/year) across Solo, Studio, and Firm plans.

---

## 2. Clarifying the "$1,000,000" Definitions (Critical Accounting Distinction)

| Metric | Definition | ChasePacket Requirement at $49/mo Blended ARPU |
|--------|------------|--------------------------------------------------|
| **$1M ARR (Annual Recurring Revenue)** | Annualized run-rate of active subscriptions (`MRR × 12`) | **$83,333 MRR** = **1,701 active paying customers** |
| **$1M MRR (Monthly Recurring Revenue)** | $1,000,000 collected *every single month* ($12M ARR) | **20,408 active paying customers** (Enterprise/multi-product scale, Year 4–5+) |
| **$1M Cumulative Revenue** | Total gross subscription revenue recognized from Day 1 to date | E.g., averaging 500 customers over 41 months or ramping from 50 → 1,700 customers over ~24–30 months |
| **$1M Cash Collected** | Actual settled cash in bank after payment processing (~2.9% + $0.30 Stripe fees), refunds, and chargebacks | Requires **~$1,033,000 gross billed** (assuming ~3.2% payment processing + refunds) |

**Primary Target:** Reach **$1,000,000 ARR ($83,333 MRR)** first, then cross **$1,000,000 cumulative cash collected**.

---

## 3. Unit Economics & Infrastructure Costs

| Line Item | Assumptions (at 100 Customers) | Assumptions (at 1,701 Customers / $1M ARR) |
|-----------|--------------------------------|-------------------------------------------|
| **MRR** | $4,900/mo | $83,349/mo |
| **Hosting + DB + Storage** | $0–$25/mo (Free/Starter tier + S3/R2 free 10GB) | ~$250–$500/mo (Dedicated VM + managed backups + R2 storage) |
| **Transactional Email (Brevo/Resend)** | $0–$20/mo | ~$150–$300/mo |
| **Payment Processing (~3.2%)** | ~$157/mo | ~$2,667/mo |
| **Gross Margin** | **~95%** | **~95.8%** |
| **Break-Even Point** | **1 paying customer ($29/mo)** covers ₹0/low-cost starter infra | Highly profitable from customer #1 |
| **Target Monthly Churn** | 4.5% (early SMB) → 3.0% (post-activation) | 3.0% (Avg lifespan = 33.3 months → **LTV = $1,617**) |
| **Target Organic/Blended CAC** | <$25 (organic content/communities) | <$250 (LTV:CAC = 6.5:1) |

---

## 4. Conversion Funnel Math (Working Backward From $1M ARR)

Assume realistic SaaS funnel benchmarks:
- Landing Visitor → Free Sign-Up: **4.0%**
- Sign-Up → Activated (creates & sends ≥1 packet): **45.0%**
- Activated → Paid Conversion: **18.0%** (overall visitor-to-paid = **0.324%**, sign-up-to-paid = **8.1%**)

To reach **1,701 active paying customers** (accounting for ~3% monthly churn over an 18–24 month ramp, requiring ~2,400 total paid conversions):
- Required Free Sign-Ups: ~**29,600 sign-ups** (~1,233/month over 24 months)
- Required Targeted Landing Visitors: ~**740,000 targeted visitors** (~30,800/month) — achievable via programmatic SEO ("Content Snare alternative", "client document checklist templates"), accounting/agency community distribution, and viral **"Powered by ChasePacket"** footer links on every zero-login client portal! (Every 1 customer sends packets to ~15–40 clients/year, creating a natural B2B referral loop.)

---

## 5. Revenue Milestones

| Milestone | Paying Customers (@ $49 ARPU avg) | MRR | Key Focus |
|-----------|-----------------------------------|-----|-----------|
| **First Customer (Free/Beta)** | 0 paid, 5 active users | $0 | Validate end-to-end packet completion without client logins |
| **First Paying Customer** | 1 | $29–$59 | Manual concierge onboarding in `r/Bookkeeping` & indie agency circles |
| **First $100 MRR** | 2–4 | ~$118 | Refine reminder cadence & revision notes based on first users |
| **First $1,000 MRR** | ~21 | ~$1,029 | Launch 10+ free SEO checklist templates + "Powered by ChasePacket" loop |
| **First $10,000 MRR ($120k ARR)** | ~205 | ~$10,045 | Programmatic comparison pages, accounting advisor partnerships |
| **First $100,000 Cumulative / ARR** | ~170 ARR ($8.3k MRR) / ~12 mos | $8.3k+ | Annual billing push (2 months free) to accelerate cash collected |
| **$1,000,000 ARR** | **1,701** | **$83,333** | Self-serve organic engine + partner/agency referral tier |

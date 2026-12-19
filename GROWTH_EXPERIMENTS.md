# Growth Experiments Log — ChasePacket

**Budget:** ₹0  
**Current Stage:** Pre-Outreach Beta Readiness (5 verified prospects prepared; 0 messages sent)  
**Last Updated:** 2026-12-19

> **Honesty Rule:** Every metric below reflects verified actuals only. Zero projections are mixed with actuals.

## Active & Planned Experiments

| ID | Channel | Hypothesis | Offer / Asset | Tracking Ref | Primary KPI | Target (7-Day) | Actual Result | Status |
|----|---------|------------|---------------|--------------|-------------|----------------|---------------|--------|
| **EXP-01** | Direct Email (5 Indian CA/Bookkeeping & Agency Firms) | Personalized, honest beta invites referencing real business workflows convert better than generic blasts. | 5 tailored emails in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) | `beta_sidhi`, `beta_ndsavla`, `beta_gkdigital`, `beta_webclaw`, `beta_flowdojo` | Replies → Signups → 1st Packet Created | 2+ replies, 1–2 active workspaces | `0` sent, `0` signups | **Blocked** (awaiting owner send approval) |
| **EXP-02** | LinkedIn Organic Post | Problem-led post ("Clients ignore login screens, not document requests") drives qualified inbound visits. | Draft post in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) | `li_beta` | Landing views → CTA clicks → Signups | 15+ visits, 2+ signups | `0` posted | **Ready** (awaiting owner posting) |
| **EXP-03** | Reddit Value-First Post (`r/Bookkeeping`, `r/agency`) | Sharing a concrete kickoff checklist (no hard pitch) builds trust and earns beta testers. | Draft post in [OUTREACH_CAMPAIGN.md](./OUTREACH_CAMPAIGN.md) | `rd_beta` | Post saves/replies → opt-in link requests | 1+ opt-in beta tester | `0` posted | **Ready** (check sub rules before post) |
| **EXP-04** | SEO Landing Pages + Rich Social Previews | Adding `og:*` / canonical tags + India GST preset lifts WhatsApp/LinkedIn share CTR and activation. | `/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative` | `seo_page_view` + `ref` | Visit-to-register conversion rate | Baseline established in Week 1 | Implemented in `1.1.4` (live tracking active) | **Live — Measuring** |
| **EXP-05** | Powered-By Viral Loop (Client Portal Footer) | Every client who completes a packet sees *"powered by ChasePacket"* and may click through. | Existing `/p/<token>` footer (`/?ref=portal`) | `portal_referral_click` | Portal-to-landing clicks | Track first 10 real client packets | `0` real client packets | **Live — Waiting for First Beta Traffic** |

## Attribution Verification
- Every `?ref=<tag>` arriving on `/`, `/for/*`, or `/compare/*` is now sanitized (`[a-z0-9_-]{1,40}`), stored in `sessionStorage`, appended to `/app?mode=register&ref=<tag>`, recorded on `POST /api/auth/register` (`signup` event), and surfaced under **Analytics → Referral Sources**.

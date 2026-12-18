# Product Specification — ChasePacket

**Product Name:** ChasePacket  
**Tagline:** *Collect client documents, approvals, and deposits — without forcing a login.*  
**Version:** 1.0 (MVP Production Build)

---

## 1. Ideal Customer Profile (ICP)
Primary ICP (High Urgency + High Willingness to Pay + Low Churn):
1. **Small Accounting, Tax & Bookkeeping Firms (1–15 staff):** Chasing W-9s, bank statements, receipts, payroll files, and engagement sign-offs from 25–300 clients every month/tax season.
2. **Boutique Web, Design & Marketing Agencies (1–10 staff):** Chasing brand assets, copy, DNS/hosting info, scope sign-offs, and upfront deposits before kicking off sprints.
3. **Independent Consultants, Legal/Immigration & Compliance Advisors:** Collecting IDs, signed forms, expiring licenses/COIs, and milestone payments.

**Why they switch to ChasePacket:**
- Clients refuse to create/remember portal passwords (`r/Bookkeeping`, `r/smallbusiness`).
- Content Snare restricts concurrent "active requests" ($35–$215/mo), punishing seasonal spikes.
- FileInvite ($825+/mo) and Clinked ($77–$239/mo) are priced for enterprise/banks.

---

## 2. Core Value Proposition
> **Send one secure, no-login request link. ChasePacket follows up automatically until every file, answer, sign-off, and deposit is complete.**

Differentiators:
1. **Zero-Login Magic Client Portal** with optional 6-digit PIN protection for sensitive packets.
2. **Unlimited Active Packets** on paid tiers (transparent flat pricing, no surprise seasonal lockouts).
3. **Item-by-Item Review Loop:** Approve or Request Revision with a specific note—clients see exact status badges (`Pending`, `Submitted`, `Approved`, `Needs Revision`) on mobile.
4. **Built-In Scope Sign-Off & Deposit/Payment Link Field:** Close the onboarding-to-kickoff loop without bloated CRM/accounting software.
5. **Automated Reminder Engine & Expiry Tracking:** Configurable cadence + trackable reminder queue/dispatch + full audit trail.

---

## 3. Complete User Journeys

### Journey A: Business Owner / Operator (Workspace Admin)
1. **Landing & Sign-Up:** Visits `/` → inspects interactive demo/pricing → clicks **Start Free** → registers workspace (`/app` auth) with email, password, business name.
2. **Quickstart Onboarding:** Guided 3-step checklist on dashboard:
   - Step 1: Pick or customize a **Packet Template** (e.g., *Bookkeeping Monthly Kit*, *Agency Website Kickoff*, *Subcontractor Compliance & COI Pack*).
   - Step 2: Create a **Client & Packet** (client name, email, due date, optional PIN lock, optional deposit/payment URL + scope summary, checklist items: file upload / text answer / checkbox sign-off / expiring doc).
   - Step 3: Copy & share the **Magic Portal Link** (and trigger/schedule reminders).
3. **Review & Approve:** Receives client submissions → inspects uploaded files/answers/sign-off → clicks **Approve** or **Request Revision** (with reason) → tracks completion % across all packets.
4. **Automated Chasing & Expiry Alerts:** Configures reminder schedule (e.g., `-3d`, `0d`, `+3d`, `+7d`) and triggers/runs scheduled reminder dispatch (SMTP/webhook or logged outbox when no mail provider configured).
5. **Analytics & Billing:** Monitors packet completion rates, turnaround time, and subscription plan limits; upgrades plan or manages workspace data export/deletion.

### Journey B: End Client (No-Login Magic Portal)
1. Opens unique magic link `/p/<token>` on phone or desktop (no password/account creation!).
2. If PIN-protected, enters the 6-digit access PIN provided by the business.
3. Sees branded header, overall progress bar (`2 of 5 completed`), due date, and clear checklist.
4. For each item:
   - Uploads PDF/image/doc (drag-drop or mobile camera/file picker)
   - Enters structured text/form fields (e.g., EIN, domain registrar, policy expiration date)
   - Reviews Scope/Engagement terms and types full name to sign off
   - Optionally clicks external Deposit/Invoice Payment Link and marks payment reference
5. Sees instant confirmation; if an item is marked **Needs Revision**, sees exact operator feedback and re-submits cleanly.

---

## 4. MVP Feature Specification

### Included in MVP (Must Work End-to-End)
- **Authentication & Workspace Security:** Email/password registration, scrypt password hashing, HMAC-signed HTTP-only session cookies, CSRF tokens, rate limiting, per-workspace tenant isolation.
- **Template Library:** 4 built-in industry templates + create/edit/duplicate custom templates.
- **Packet Builder & Management:** Create packet from template or scratch, add/edit/remove items (`file`, `text`, `signoff`, `expiring_doc`), set due dates, optional 6-digit PIN, optional payment/deposit URL & amount, status filters (`draft`, `sent`, `in_progress`, `completed`, `archived`).
- **Zero-Login Client Portal (`/p/:token`):** Responsive mobile-first portal, PIN gate, file uploads (validated MIME/extension & size, stored safely outside webroot), text responses, e-consent sign-off with timestamp/IP audit, live progress calculation.
- **Item-Level Review Workflow:** Workspace owner downloads uploaded files securely, approves or requests revision with notes, updates packet completion automatically.
- **Reminder Engine & Audit Log:** Configurable reminder cadence per packet, manual "Send Nudge Now" + background/cron-callable reminder processor (`/api/reminders/process` / internal timer), real SMTP support via env vars OR honest local outbox log (never faking delivered emails!).
- **Analytics & Funnel Tracking:** Landing page & portal telemetry events (`page_view`, `cta_click`, `signup`, `packet_created`, `portal_opened`, `item_submitted`, `packet_completed`) stored in SQLite and surfaced in an in-app Analytics tab.
- **Plan & Billing Readiness:** Plan tiers (`Free Starter: 3 active packets`, `Solo $29/mo: Unlimited`, `Studio $59/mo: Unlimited + Custom Branding + Expiry Alerts`, `Firm $119/mo: Multi-brand + Priority`), enforced cleanly in backend with Stripe Checkout / Payment Link webhook-ready architecture (no fake payments!).
- **Privacy & Data Controls:** One-click JSON data export of workspace and permanent workspace deletion (GDPR/privacy compliance).
- **In-App Help & Onboarding Docs:** `/docs` and in-app Quickstart guide.

### Intentionally Deferred (Post-MVP, Avoid Bloat)
- Native QuickBooks/Xero two-way sync (wait until customers request post-launch).
- Built-in credit card processing (use existing Stripe/Razorpay/Wise payment links first to avoid fintech compliance overhead at ₹0 budget).
- Multi-seat RBAC beyond owner + invited team member invite scaffold (keep solo/small-team fast first).

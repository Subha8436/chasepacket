# ChasePacket

**Zero-login client onboarding, document collection, sign-off, and automated chasing SaaS.**

> Send one secure, password-free portal link. ChasePacket follows up automatically until every W-9, brand asset, COI expiration date, scope sign-off, and deposit is complete.

---

## Features Implemented
- **Zero-Login Client Portal (`/p/:token`)**: Mobile-first checklist portal with 192-bit unguessable tokens and optional 6-digit `scrypt` PIN protection.
- **4 Item Types**:
  - `file`: Binary document uploads (10 MB cap, extension + MIME allowlist, stored outside webroot)
  - `expiring_doc`: File upload + mandatory expiration date (`YYYY-MM-DD`) tracked in Analytics
  - `text`: Structured client answers
  - `signoff`: Typed full-name engagement/scope authorization
- **Item-Level Operator Review (`/app`)**: Secure file downloads, 1-click **Approve**, or **Request Revision** with mandatory reviewer notes.
- **Automated Reminder Engine & Audit Log**: Configurable cadence + manual nudges + due-date scheduler (`RESEND_API_KEY` supported, or honest `logged_no_provider` Outbox Audit mode).
- **Plan Enforcement & Privacy Controls**: Free Starter (3 active packets) vs Unlimited Solo/Studio/Firm plans, full JSON workspace export, and permanent workspace deletion.
- **Zero External Runtime Dependencies**: Uses Node.js built-in `node:sqlite`, `node:crypto`, `node:http`, and `node:test`.

---

## Quickstart (Local / Android Termux / Free Cloud Tiers)

Requirements: **Node.js >= 22.5** (tested on Node `v26.13.1`).

```bash
cp .env.example .env   # optional
npm start
```

Open:
- Landing page: `http://localhost:3000/`
- Workspace App: `http://localhost:3000/app`
- Documentation: `http://localhost:3000/docs`
- Healthcheck: `http://localhost:3000/health`

Run automated tests:
```bash
npm test
```

---

## Repository Docs
- [RESEARCH.md](./RESEARCH.md) — 10-opportunity scoring matrix, citations, and hypothesis validation
- [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) — ICP, user journeys, MVP specification
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Tech stack, SQLite schema, security model, API surface
- [REVENUE_MODEL.md](./REVENUE_MODEL.md) — Pricing, unit economics, $1M ARR vs MRR vs cash collected math
- [MARKETING_PLAN.md](./MARKETING_PLAN.md) — Brand guidelines, SEO, community distribution, scripts
- [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) — Threat model and verification audit
- [PROJECT_STATUS.md](./PROJECT_STATUS.md) — Current execution state and owner action items

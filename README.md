# ChasePacket

**Zero-login client onboarding, document collection, sign-off, and automated chasing SaaS.**

> Send one secure, password-free portal link. ChasePacket follows up automatically until every W-9, brand asset, COI expiration date, scope sign-off, and deposit is complete.

---

## Production Capabilities
- **Zero-Login Client Portal (`/p/:token`)**: 192-bit unguessable tokens, optional 6-digit `scrypt` PIN lock, mobile-first uploads, magic-byte file verification, typed sign-offs, and expiring document tracking.
- **Persistent Free-Tier Architecture**: Local `node:sqlite` + filesystem OR remote **Turso** HTTP pipeline + `db_blob` storage (`render.yaml` included for ₹0 Render Free Tier with zero ephemeral data loss).
- **Transactional Email (`src/services/mailer.js`)**: Resend, Brevo, and zero-dependency STARTTLS/TLS SMTP (`AUTH PLAIN`) with transparent `outbox_audit_mode` fallback.
- **India & Global Monetization (`src/services/billing.js`)**: Dodo Payments, Razorpay Subscriptions, and HMAC-signed Sandbox webhooks with idempotent deduplication.
- **Backup & Verified Restore**: `npm run backup` and `npm run restore` with SHA-256 archive & blob verification.
- **SEO & Funnel Analytics**: `/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative`, `/sitemap.xml`, `/robots.txt`, and live funnel tracking.

---

## Quickstart

Requirements: **Node.js >= 22.5** (zero external runtime dependencies).

```bash
cp .env.example .env
npm start
```

Run tests:
```bash
npm test
```

Run verified backup & restore:
```bash
npm run backup -- ./backups/snapshot.json
npm run restore -- ./backups/snapshot.json
```

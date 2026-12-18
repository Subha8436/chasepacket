# Smoke-Test Report — ChasePacket

**Status:** Pre-Deployment Baseline Verified; **Live Production Verification Pending** (awaiting Turso + Render provisioning).

---

## 1. Pre-Deployment Verified Evidence (GitHub + Local)
- **Repository:** `https://github.com/Subha8436/chasepacket` (`main` branch)
- **GitHub Actions CI (Run `5029097...`):** Passed (`4/4` test suites, `0` failures on Ubuntu Node 22)
- **Automated Test Suite (`npm test`):**
  1. End-to-end SaaS auth, CSRF, cross-tenant IDOR isolation, Free-tier 3-packet limit, binary PDF upload & exact download, item revision/approval -> `completed`, PIN lock, analytics, JSON export, and workspace deletion — **PASS**
  2. Rate limiting (`X-Forwarded-For` ignored by default + global PIN limit), automated due-reminder scheduler, static routes, traversal block — **PASS**
  3. Magic-byte upload validation, `expiring_doc` empty-file date update, `409` completed lock, invalid date/amount `400` validation, disk cleanup — **PASS**
  4. `db_blob` restart persistence, cross-driver backup/restore (`db_blob` -> `local`), HMAC-signed sandbox billing webhooks (`active`, duplicate `idempotency`, `payment.failed`, `cancelled`, `expired`), SEO routes (`/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative`, `/sitemap.xml`, `/robots.txt`) — **PASS**
- **Dev SMTP Check (Ethereal Sandbox Only — NOT Production Evidence):** `smtp.ethereal.email:587` STARTTLS returned `delivery_status: 'sent'`. Production delivery via Resend/Brevo remains unverified until domain DNS + API key are added.

---

## 2. Live Production Smoke-Test Matrix (To Execute Immediately Post-Deploy)

| Check | Target | Expected Result | Actual Result |
|-------|--------|-----------------|---------------|
| Healthcheck | `GET <URL>/health` | `200`, `db: "turso_http"`, `storage: "db_blob"`, `billingMode: "sandbox"` | *Pending deploy* |
| Landing & SEO | `GET /`, `/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative` | `200` + telemetry `landing_view` / `seo_page_view` recorded | *Pending deploy* |
| Auth & Session | Register + Login via `/app` over HTTPS | `201`/`200`, `Secure; HttpOnly` cookie set | *Pending deploy* |
| Persistence Across Restart | Create packet → upload PDF via `/p/:token` → restart Render service → download file | Exact SHA-256 bytes returned after restart | *Pending deploy* |
| Backup & Restore | Export Turso snapshot → restore to clean test DB | Exact checksum & blob recovery | *Pending deploy* |
| Production Email | Send packet invite via Resend/Brevo to controlled inbox | Received in inbox (`delivery_status: "sent"`) | *Pending Resend/Brevo key* |
| Sandbox Billing Webhook | Signed `POST /api/billing/webhooks/sandbox` (`active` → duplicate → `expired`) | Plan upgrades & expires; `actualLiveMrrUsd = 0` | *Pending deploy* |

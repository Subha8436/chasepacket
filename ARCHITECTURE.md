# Technical Architecture — ChasePacket

## 1. Technology Stack (₹0 Budget & Persistent Free-Tier Ready)
- **Runtime:** Node.js `v26.13.1` (compatible with Node 22.5+ LTS, zero external npm runtime dependencies)
- **Database (`src/db/adapter.js`):**
  - `LocalSqliteAdapter`: built-in `node:sqlite` (`DatabaseSync` with WAL + foreign keys) for local/VPS/Docker.
  - `TursoHttpAdapter`: remote Turso/libSQL over HTTPS Hrana v2 `/v2/pipeline` (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`) for zero-card persistent cloud hosting on ephemeral PaaS free tiers (Render Free).
- **File Storage (`src/services/storage.js`):**
  - `local`: `data/uploads/<workspace_id>/` outside static webroot.
  - `db_blob`: base64 binary storage in `file_blobs` table inside SQLite/Turso (persists across ephemeral container sleeps/redeploys).
- **Transactional Mailer (`src/services/mailer.js`):**
  - Supports Resend HTTP API (`RESEND_API_KEY`), Brevo HTTP API (`BREVO_API_KEY`), zero-dependency STARTTLS/TLS SMTP (`SMTP_HOST`), or transparent `outbox_audit_mode`.
- **Billing & Webhooks (`src/services/billing.js`):**
  - Supports Dodo Payments (`dodo`), Razorpay Subscriptions (`razorpay`), and HMAC-signed `sandbox` mode with `webhook_events` deduplication (`UNIQUE(provider, external_event_id)`) and `billing_transactions` reconciliation.
- **Backup & Restore (`scripts/backup.js`, `scripts/restore.js`):**
  - Full snapshot export/restore with SHA-256 archive checksum and per-blob SHA-256 verification.

---

## 2. Database Schema
- `workspaces`, `users`, `sessions`, `templates`, `clients`, `packets`, `packet_items`, `uploaded_files`, `file_blobs`, `reminder_logs`, `billing_transactions`, `webhook_events`, `analytics_events`.

---

## 3. API & SEO Routes
- **Public & SEO:** `/`, `/for/bookkeepers`, `/for/agencies`, `/compare/content-snare-alternative`, `/docs`, `/privacy`, `/terms`, `/sitemap.xml`, `/robots.txt`, `/health`.
- **Portal (No Login):** `/p/:token`, `/api/portal/:token`, `/api/portal/:token/unlock`, `/api/portal/:token/items/:itemId/submit`, `/api/portal/:token/payment-confirm`.
- **Workspace & Billing:** `/api/auth/*`, `/api/packets/*`, `/api/packets/demo`, `/api/templates/*`, `/api/clients/*`, `/api/reminders/*`, `/api/files/:fileId/download`, `/api/analytics/summary`, `/api/billing/status`, `/api/billing/checkout`, `/api/billing/webhooks/:provider`, `/api/workspace/export`, `DELETE /api/workspace`.

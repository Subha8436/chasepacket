# Technical Architecture — ChasePacket

## 1. Technology Stack (₹0 Budget & Android-Accessible)
- **Runtime:** Node.js `v26.13.1` (compatible with Node 22.5+ LTS)
- **Database:** Built-in `node:sqlite` (`DatabaseSync` with WAL mode and foreign keys enabled) — zero native C++ build dependencies, runs identically on Android Termux, Linux containers, Render, Fly.io, and Railway.
- **Backend Framework:** Zero-dependency modular HTTP server (`node:http`, `node:crypto`, `node:fs/promises`, `node:path`) with strict middleware pipeline (security headers, rate limiting, CSRF verification, session parsing, multipart file parser).
- **Frontend:** Responsive vanilla HTML5 + modern CSS3 + modular ES6 client JS (mobile-first design, works fast on 3G Android devices and desktop browsers without heavy build chains).
- **Email Dispatch:** Configurable SMTP/HTTP webhook (Resend / Brevo / Postmark free tiers via standard `fetch` or SMTP env vars) with safe **Outbox Audit Mode** when no external mail API key is configured (logs exact rendered reminders transparently without claiming external delivery).
- **Testing:** Built-in `node:test` + `node:assert` integration & security test suite.

**Why Zero-Dependency Node.js + `node:sqlite`?**
1. Zero `npm` supply-chain risk and zero native compilation failures on Android Termux (`aarch64`).
2. Instant cold start (<50ms) on ₹0 free tiers (Render Free, Fly.io, Koyeb, or self-hosted).
3. Entire database is a single portable SQLite file (`data/chasepacket.db`) easily backed up or migrated.

---

## 2. Database Schema (SQLite)

- `workspaces`: `id`, `name`, `slug`, `plan` (`free`, `solo`, `studio`, `firm`), `brand_color`, `created_at`
- `users`: `id`, `workspace_id`, `email` (unique), `full_name`, `password_hash` (scrypt salt:hash), `role`, `created_at`
- `sessions`: `id`, `user_id`, `workspace_id`, `token_hash`, `csrf_token`, `expires_at`, `created_at`
- `templates`: `id`, `workspace_id` (nullable for global system presets), `name`, `category`, `description`, `items_json`, `created_at`
- `clients`: `id`, `workspace_id`, `name`, `email`, `company`, `phone`, `created_at`
- `packets`: `id`, `workspace_id`, `client_id`, `title`, `description`, `portal_token_hash`, `portal_token_raw` (stored encrypted or generated on creation — wait: for owner to copy magic link anytime, store `portal_token` as 32-byte random hex with strict workspace ownership check, and index it!), `pin_hash` (nullable), `status` (`draft`, `sent`, `in_progress`, `completed`, `archived`), `due_date`, `reminder_cadence_json`, `next_reminder_at`, `payment_url`, `payment_amount_cents`, `payment_status` (`none`, `pending`, `paid`), `scope_summary`, `created_at`, `updated_at`, `completed_at`
- `packet_items`: `id`, `packet_id`, `workspace_id`, `sort_order`, `title`, `instructions`, `item_type` (`file`, `text`, `signoff`, `expiring_doc`), `required`, `status` (`pending`, `submitted`, `approved`, `needs_revision`), `response_text`, `file_id`, `expires_on`, `reviewer_note`, `submitted_at`, `reviewed_at`
- `uploaded_files`: `id`, `workspace_id`, `packet_id`, `item_id`, `original_name`, `stored_name`, `mime_type`, `size_bytes`, `sha256`, `created_at`
- `reminder_logs`: `id`, `workspace_id`, `packet_id`, `channel` (`email`, `webhook`, `outbox_log`), `recipient_email`, `subject`, `body_preview`, `delivery_status` (`sent`, `logged_no_provider`, `failed`), `triggered_by` (`manual`, `scheduler`), `created_at`
- `analytics_events`: `id`, `workspace_id` (nullable for public funnel), `packet_id` (nullable), `event_name`, `metadata_json`, `created_at`

---

## 3. Security Architecture
1. **Password Security:** `crypto.scryptSync(password, salt, 64)` with 16-byte random salt and `crypto.timingSafeEqual` verification.
2. **Session & CSRF:** HTTP-only, `SameSite=Lax` signed session cookies (`__cp_session`) backed by server-side `sessions` table; mutating authenticated API calls require `X-CSRF-Token` header matching the session CSRF token.
3. **Tenant Isolation:** Every authenticated query filters strictly by `req.auth.workspaceId`. Cross-workspace access returns `404` or `403`.
4. **Zero-Login Portal Security:** 256-bit random unguessable hex token (`crypto.randomBytes(32).toString('hex')`); optional 6-digit PIN verified with scrypt/HMAC + portal session cookie scoped strictly to that `packet_id`; rate-limited PIN attempts (max 5 failed attempts / 15 min).
5. **File Upload Hardening:**
   - Max file size: 10 MB per file.
   - Allowlist extensions & MIME types (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.csv`, `.txt`, `.doc`, `.docx`, `.xls`, `.xlsx`).
   - Random UUID stored filename (`crypto.randomUUID()`); original filename sanitized on `Content-Disposition: attachment` download; `X-Content-Type-Options: nosniff`.
   - Files stored in `data/uploads/<workspace_id>/` outside public static directory.
6. **Rate Limiting & Abuse Prevention:** Sliding-window in-memory rate limiter on auth endpoints, PIN verification, portal submissions, and public event tracking.
7. **HTTP Security Headers:** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 4. API Surface
- **Public & Marketing:**
  - `GET /` — Landing page + pricing + interactive walkthrough
  - `GET /docs` — Onboarding & documentation page
  - `GET /privacy` & `GET /terms` — Privacy & Terms summary
  - `GET /health` — Healthcheck (`{ ok, db, uptime }`)
  - `POST /api/analytics/track` — Public funnel telemetry
- **Authentication:**
  - `POST /api/auth/register` — Create workspace + owner account
  - `POST /api/auth/login` — Authenticate & issue session cookie
  - `POST /api/auth/logout` — Revoke session
  - `GET /api/auth/me` — Current user, workspace, CSRF token, plan usage
- **Workspace & Templates:**
  - `GET /api/templates` / `POST /api/templates` / `DELETE /api/templates/:id`
  - `GET /api/clients` / `POST /api/clients`
  - `PATCH /api/workspace` — Update workspace name/brand color
  - `GET /api/workspace/export` — Download full JSON data export
  - `DELETE /api/workspace` — Permanently delete workspace & all files
- **Packets & Review:**
  - `GET /api/packets` / `POST /api/packets` / `GET /api/packets/:id` / `PATCH /api/packets/:id` / `DELETE /api/packets/:id`
  - `POST /api/packets/:id/items/:itemId/review` — Approve or Request Revision (`note`)
  - `POST /api/packets/:id/remind` — Send/log manual reminder immediately
  - `POST /api/reminders/run` — Process due automated reminders (scheduler endpoint / internal timer)
  - `GET /api/files/:fileId/download` — Authenticated secure file download
  - `GET /api/analytics/summary` — Workspace KPIs + funnel metrics
- **Zero-Login Client Portal:**
  - `GET /p/:token` — Client portal UI
  - `GET /api/portal/:token` — Portal state (enforces PIN gate if configured)
  - `POST /api/portal/:token/unlock` — Verify 6-digit PIN
  - `POST /api/portal/:token/items/:itemId/submit` — Submit text, sign-off, expiry date, or multipart file upload
  - `POST /api/portal/:token/payment-confirm` — Client marks deposit/invoice payment reference

---

## 5. ₹0 Deployment Path (Android-Friendly)
1. **Local / Tunnel Demo:** `node server.js` (runs directly in Termux on Android).
2. **Free Cloud Tier (Render / Koyeb / Fly.io):** Push repo to GitHub (`gh` CLI already authenticated) → deploy Web Service with `node src/server.js` and persistent volume/Turso/SQLite backup, managed entirely from GitHub + mobile browser.

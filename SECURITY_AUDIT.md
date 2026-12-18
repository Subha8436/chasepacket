# Security Audit & Verification Report — ChasePacket

**Status:** Verified after Independent Subagent Security & QA Audit + Regression Fixes (`npm test`: 3/3 suites passing).

## 1. Threat Model & Verified Controls

| Threat | Implemented Control | Verification Status |
|--------|---------------------|---------------------|
| Credential theft / weak hashing | `scrypt` (64-byte derived key, 16-byte random salt) + `timingSafeEqual` | **Verified** |
| Session hijacking | 256-bit opaque random session token stored as SHA-256 hash in SQLite `sessions`; `HttpOnly`, `SameSite=Lax`, `Secure` when `HTTPS` / `COOKIE_SECURE=true` | **Verified** |
| CSRF on state-changing routes | Per-session random `csrf_token` verified with `timingSafeStringEqual` on all `POST`/`PATCH`/`DELETE` authenticated `/api/*` routes | **Verified** |
| Cross-tenant IDOR | All workspace queries require `WHERE workspace_id = ?` from authenticated session | **Verified (tested)** |
| Brute-force login / PIN guessing | `trustProxy` defaults to `false` (ignores spoofed `X-Forwarded-For`); per-IP+packet limit (5/15m) + global per-packet PIN limit (20/15m) | **Verified (tested)** |
| Malicious file upload / path traversal | Plan cap (5 MB Free, 10 MB paid), extension allowlist + MIME allowlist + magic-byte content inspection, `randomHex(16)` filenames, `Content-Disposition: attachment`, disk cleanup on replace/delete | **Verified (tested)** |
| Client tampering with approved/completed packets | Approved items and `completed` packets return `409`; `draft` and `archived` portals return `404` | **Verified (tested)** |
| XSS / Clickjacking | `esc()` HTML escaping on all UI renders, `Content-Security-Policy` (`script-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` | **Verified** |
| Secret leakage | All secrets via `process.env` (`.gitignore` excludes `.env`, `data/`); zero hardcoded credentials | **Verified** |
| Privacy / GDPR deletion | Workspace JSON export (`GET /api/workspace/export`) & permanent deletion (`DELETE /api/workspace`, deletes DB rows and disk uploads) | **Verified (tested)** |

## 2. Independent Audit Findings Resolved
An independent Security & QA Auditor subagent identified defects in the initial build—all High & Medium items were fixed and covered by automated regression tests:
- Fixed `X-Forwarded-For` rate-limit spoofing (`trustProxy` default `false` + global per-packet PIN limiter).
- Added magic-byte file content verification (closing disguised `application/octet-stream` payloads).
- Prevented client portal access to `draft` packets and `409`-locked `approved` items / `completed` packets.
- Fixed empty browser `FormData` file input handling when updating `expires_on` on `expiring_doc` items.
- Added strict calendar date (`isValidCalendarDate`) and numeric `payment_amount_cents` validation (`400` instead of `500`).
- Added malformed URL/Host crash protection and `+ path.sep` static path boundary check in `src/server.js`.
- Fixed reminder scheduler skipping packets with 0 pending items, added in-process queue lock, and retry backoff on delivery failure.
- Added orphaned file cleanup on item replacement and packet deletion.

## 3. Known Limitations & Owner Action Items
- **Email Delivery:** Supports Resend HTTP API (`RESEND_API_KEY`, `FROM_EMAIL`). Without it, reminders record honestly in `reminder_logs` with `delivery_status = 'logged_no_provider'`. Generic SMTP is not bundled to keep zero dependencies.
- **Billing:** Paid plan upgrades are blocked (`402 BILLING_PROVIDER_REQUIRED`) unless live Stripe/Razorpay checkout is configured by the owner (no fake charges).
- **Multi-user Teams & E-Consent IP:** Single-owner workspace model in v1.0; e-consent sign-off stores typed name + ISO timestamp (`submitted_at`).

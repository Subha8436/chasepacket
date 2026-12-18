# Security Audit & Threat Model — ChasePacket

**Status:** Pre-build threat model & controls specification (to be independently verified post-build).

## 1. Threat Model & Mitigations

| Threat | Mitigation Implemented | Verification Status |
|--------|------------------------|---------------------|
| Credential theft / weak hashing | `scrypt` (64-byte derived key, 16-byte random salt) + `timingSafeEqual` | Pending build & test |
| Session hijacking | 256-bit random session token hashed with SHA-256 in DB; `HttpOnly`, `SameSite=Lax` cookie | Pending build & test |
| CSRF on state-changing routes | Per-session random `csrf_token` verified on all `POST`/`PATCH`/`DELETE` `/api/*` authenticated routes | Pending build & test |
| Cross-tenant IDOR | All workspace queries require `WHERE workspace_id = ?` from authenticated session | Pending build & test |
| Brute-force login / PIN guessing | Sliding-window IP+route rate limiter; PIN verification throttled to 5 tries / 15 min | Pending build & test |
| Malicious file upload / path traversal | 10MB cap, extension/MIME allowlist, UUID stored filenames, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` | Pending build & test |
| XSS / Clickjacking | Strict HTML escaping (`escapeHtml`) on all dynamic renders; `Content-Security-Policy` & `X-Frame-Options: DENY` | Pending build & test |
| Secret leakage | All secrets via `process.env` (`.gitignore` excludes `.env`, `data/`); zero hardcoded credentials | Pending build & test |
| Privacy / GDPR deletion | Workspace JSON export (`GET /api/workspace/export`) & full deletion (`DELETE /api/workspace`) | Pending build & test |

## 2. Known Operational Boundaries (Honest Disclosure)
- Email delivery uses configured SMTP/Resend/Brevo credentials via environment variables. When none are configured in a ₹0 local environment, ChasePacket records reminders transparently in `reminder_logs` with `delivery_status = 'logged_no_provider'` and never pretends emails were externally delivered.
- Subscription plan upgrades enforce real tier limits in the backend; live payment checkout requires connecting the owner's Stripe/Razorpay payment links or keys (to avoid creating unauthorized financial accounts).

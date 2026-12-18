# Live Production Smoke-Test Report — ChasePacket

**Public URL:** `https://chasepacket.onrender.com/`  
**Tested At:** 2026-12-18T14:08 UTC (`uptimeSec: 607`)

---

## 1. Live Production Verification Results (`https://chasepacket.onrender.com`)

| # | Check | Status | Observed Evidence |
|---|-------|--------|-------------------|
| 1 | **Turso Connectivity** | **PASS** | `/health` returned `"db":"turso_http"`, `"storage":"db_blob"` |
| 2 | **Health Endpoint** | **PASS** | `GET /health` → `HTTP 200`, `{"ok":true,"service":"chasepacket","db":"turso_http","storage":"db_blob","emailProvider":"outbox_audit_mode","billingMode":"disabled","uptimeSec":607}` |
| 3 | **Registration & Login** | **PASS** | `POST /api/auth/register` (`usr_bf5f9eff719e5d3c`, `ws_385d58f22f9880f6`) → `201`; `POST /api/auth/login` → `200` + session cookie & CSRF token |
| 4 | **Packet Creation** | **PASS** | `POST /api/packets` → `packet_ok=true`, 48-char cryptographic `portal_token`, `itm_c00bb58fde73414a` |
| 5 | **Client Portal Access** | **PASS** | `GET /p/<token>` → `HTTP 200`; `GET /api/portal/<token>` → `ok=true locked=false items=1` |
| 6 | **Document Upload & Download** | **PASS** | Multipart PDF upload (`fil_0b56f25901b13e66`) + authenticated download SHA-256 matched identically: `d7dd0115be8b79ae057b3f6ca0fcee578085ba6919dcb70e8643a2aff537d9b5` |
| 7 | **Cleanup of Smoke Workspace** | **PASS** | `DELETE /api/workspace` → `{"ok":true}` |
| 8 | **Restart Persistence** | **PENDING** | Awaiting Render service restart/redeploy after setting missing env vars |
| 9 | **Production Email (Resend/Brevo)** | **PENDING** | Currently `"emailProvider":"outbox_audit_mode"` (no Resend/Brevo key set) |
| 10 | **Sandbox Billing Webhook** | **PENDING** | Currently `"billingMode":"disabled"` (needs `BILLING_MODE=sandbox` + `BILLING_WEBHOOK_SECRET`) |

---

## 2. Missing / Misconfigured Render Environment Variables Detected Live
1. **`APP_BASE_URL` (CRITICAL — Missing):** `GET /sitemap.xml` returned `<loc>http://localhost:10000/</loc>`. Must be set to `https://chasepacket.onrender.com/` so portal links in emails, sitemaps, and checkout redirects use the public HTTPS URL.
2. **`BILLING_MODE` & `BILLING_WEBHOOK_SECRET`:** Currently `"disabled"`. Set `BILLING_MODE=sandbox` and a random `BILLING_WEBHOOK_SECRET` to verify checkout/webhook reconciliation without real charges.
3. **`RESEND_API_KEY` or `BREVO_API_KEY` + `FROM_EMAIL`:** Currently unset (`outbox_audit_mode`). Required for verified production email delivery.

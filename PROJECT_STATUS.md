# Project Status — ChasePacket

**Last Updated:** 2026-12-18  
**Public URL:** `https://chasepacket.onrender.com/`

## Verified Live State
- **GitHub CI (`56d29f2`):** GREEN (`https://github.com/Subha8436/chasepacket/actions/runs/50307231834`)
- **Render Web Service + Turso DB (`db_blob`):** LIVE & VERIFIED (`GET /health` → `db: "turso_http"`, `storage: "db_blob"`; Register, Login, Packet Creation, Portal Access, PDF Upload & SHA-256 Download all passed live in `SMOKE_TEST_REPORT.md`).
- **Missing Render Env Vars Identified:**
  1. `APP_BASE_URL=https://chasepacket.onrender.com/` (currently defaulting to `http://localhost:10000` in `/sitemap.xml`)
  2. `BILLING_MODE=sandbox` + `BILLING_WEBHOOK_SECRET` (currently `disabled`)
  3. `RESEND_API_KEY` or `BREVO_API_KEY` + `FROM_EMAIL` (currently `outbox_audit_mode`)
- **Pending Live Checks:**
  - Restart persistence check on Render (will verify immediately after owner updates Render env vars and triggers redeploy/restart).
  - Real email delivery via Resend/Brevo once domain & key are configured.
  - Sandbox billing webhook test once `BILLING_MODE=sandbox` is enabled on Render.

## Current Actual Metrics
- **Beta Prospects Contacted:** `0` (5 drafted in `OUTREACH_CAMPAIGN.md`, awaiting email auth + restart check + send approval)
- **Paying Customers:** `0`
- **Actual Revenue / Live MRR:** `$0`

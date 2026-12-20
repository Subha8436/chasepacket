# Production Email Activation Plan & Trigger Audit — ChasePacket

**Date:** 2026-12-20  
**Current Production State:** `EMAIL_ENABLED=false` (`outbox_audit_mode`) — **NOT YET ENABLED**  
**Verified Precondition:** Controlled single test email via Brevo (`chasepacket@notify.kiranabook.online`) arrived in the Zoho Inbox (`subhasish@kiranabook.online`) with **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**, and **`header.from=notify.kiranabook.online`**.

---

## 1. Complete Audit of Every Email Trigger in Codebase

| # | Trigger | Route / Source | Recipient | Duplicate-Send Protection | Failure Handling | Tenant Isolation | Audit Logging |
|---|---------|----------------|-----------|---------------------------|------------------|------------------|---------------|
| 1 | **Initial packet invite** | `POST /api/packets` (`send_initial_reminder: true`; **default checked** in `public/app.html` line 277) | `client.email` | **None** — rapid double-submit can create two packets and send two invites. | Failures recorded as `delivery_status='failed'` in `reminder_logs`; packet creation still returns `201`. | `requireAuth` + CSRF; `workspace_id = auth.workspace.id`. | `reminder_logs` + `analytics_events` (`reminder_dispatched`, includes `messageId` when sent). |
| 2 | **Revision request notice** | `POST /api/packets/:id/items/:itemId/review` (`decision: 'needs_revision'`) | `client.email` | **None** — repeating the request sends duplicate notices immediately. | Failures recorded as `failed`; item status remains `needs_revision`. | `WHERE id = ? AND packet_id = ? AND workspace_id = ?` + CSRF. | `reminder_logs` + `analytics_events`. |
| 3 | **Manual nudge** | `POST /api/packets/:id/remind` | `client.email` | **Gap (High):** **No cooldown or per-packet rate limit.** Repeated taps burn Brevo's 300/day quota and risk spam complaints. | Failures recorded as `failed`; HTTP `200` returned with `reminder.delivery_status='failed'`. | `WHERE id = ? AND workspace_id = ?` + CSRF. | `reminder_logs` + `analytics_events`. |
| 4 | **Scheduled auto-reminders** | Background `setInterval` (`60s` in `src/server.js`) & `POST /api/reminders/run` | `client.email` | In-memory `isProcessingQueue` mutex + `next_reminder_at` advance + plan check (`allowAutoReminders` = Solo+ only). Single-instance safe; not multi-replica safe. | **Gap (High):** Persistent failure reschedules `+1 hour` **indefinitely** (no max-retry cap or dead-letter stop). | Manual run filters `p.workspace_id = ?`; scheduler processes only `sent`/`in_progress` packets with pending/needs-revision items on Solo+ plans. | `reminder_logs` + `analytics_events`. |
| 5 | **Admin controlled test** | `POST /api/admin/email-test` | **Hardcoded `ADMIN_EMAIL`** | `3 / 15m` per-user + global limiter, `400 RECIPIENT_LOCKED`, UI 1-shot button lock. | HTTP `502` with secret-redacted `detail`; zero auto-retry. | Exact `ADMIN_EMAIL` match + CSRF. | `analytics_events` (`admin_email_test`). |

*(Note: `POST /api/packets/demo` explicitly sets `send_initial_reminder: false`, so loading a demo packet never sends an email.)*

---

## 2. Pre-Activation Hardening Required — **Phase A & A2 COMPLETED (`v1.2.0`–`v1.2.1`)**

| Priority | Gap Identified | Status & Implementation |
|----------|----------------|-------------------------|
| **High** | No rate limit / cooldown on `POST /api/packets/:id/remind` | **DONE (`v1.2.0`):** DB-backed 10-minute per-packet cooldown (`429 REMINDER_COOLDOWN`) + per-workspace `15 / 15m` burst limiter (`429 RATE_LIMITED`). |
| **High** | Infinite `+1 hour` retry loop on permanent failure (`src/services/reminders.js`) | **DONE (`v1.2.0`):** `MAX_CONSECUTIVE_FAILURES = 3` — halts auto-retries (`next_reminder_at = NULL`) and logs non-secret warning after 3 consecutive failures. |
| **High** | No batch cap / FIFO ordering on `processDueReminders()` | **DONE (`v1.2.1`):** `MAX_REMINDERS_PER_RUN = 5` (clamped hard ceiling), `ORDER BY p.next_reminder_at ASC, p.created_at ASC`, clears `free` rows without starving paid rows, leaves deferred reminders untouched for next tick. |
| **Medium** | No duplicate guard on `needs_revision` notice | **DONE (`v1.2.0`):** 2-minute DB-backed dedupe per packet + subject (`revisionNoticeSkipped: true`). Also tagged initial invites explicitly as `initial_invite` in `reminder_logs`. |
| **Medium** | `POST /api/packets` defaults `cp-send-now` checked | Operational awareness: when `EMAIL_ENABLED` turns `true`, use your own email (`subhasish@kiranabook.online`) on any test packet first. |
| **Low** | `isProcessingQueue` is in-memory only | Acceptable while running 1 Render Free instance; replace with DB atomic claim before scaling to 2+ instances. |
| **Post-Beta** | Shared `SUPPORT_EMAIL` `Reply-To` & no bounce webhook | Route `Reply-To` per workspace owner if desired; add Brevo transactional webhook (`hard_bounce`, `spam`) to suppress bad addresses automatically. |

**Read-Only Turso Preflight Verified (`2026-12-20`):** `free / completed / NONE: 1`, `free / in_progress / NONE: 1`. Zero paid-plan packets, zero scheduled reminders. **Phase B Status: `GO`.**

---

## 3. Safe Phased Production Activation Plan

1. **Phase A — Pre-Flight Code Hardening (Autonomous, `EMAIL_ENABLED=false` stays ON)**
   - Implement the two High-priority guards (per-packet manual reminder cooldown + max 3 consecutive retry cap) and short revision-notice dedupe.
   - Run full `npm test` + GitHub Actions CI + confirm live `/health` stays `outbox_audit_mode`.
2. **Phase B — Explicit Owner Activation Window**
   - Confirm zero unintended packets exist in Turso with pending `next_reminder_at` timestamps or real external client emails.
   - Owner flips **one** Render env var: `EMAIL_ENABLED` = `true` → **Save Changes**.
   - Verify `GET https://chasepacket.onrender.com/health` returns `"emailProvider": "brevo"`.
3. **Phase C — Controlled Live Workflow Smoke Test (Owner's Own Email Only)**
   - Using `subhasish@kiranabook.online` as the client on **1** test packet:
     1. Trigger initial invite (`POST /api/packets`).
     2. Trigger 1 `Request Revision` notice.
     3. Trigger 1 manual nudge (`Send Nudge Now`).
     4. Verify cooldown blocks a second immediate nudge (`429`).
     5. Inspect Brevo logs + Zoho inbox (`SPF/DKIM/DMARC = PASS`, `Reply-To: info@kiranabook.online`, clean formatting).
4. **Phase D — Beta Monitoring (First 7 Days)**
   - Keep volume strictly transactional and low (well under Brevo Free's 300/day limit).
   - Check Brevo **Transactional → Logs** daily for bounces, blocks, or spam complaints (`0` tolerated).

---

## 4. Emergency Rollback Procedure (< 60 Seconds)

If any duplicate send, unexpected bounce spike, wrong content, or provider error occurs:

1. **Instant Stop:** Open **Render Dashboard → `chasepacket` → Environment** → change **`EMAIL_ENABLED`** back to **`false`** → tap **Save Changes**.
2. **Verify Rollback:** Wait ~30–60s and open `https://chasepacket.onrender.com/health` — confirm `"emailProvider": "outbox_audit_mode"`.
3. **Optional Key Revocation (if compromise suspected):** Open **Brevo → SMTP & API → API Keys** → revoke `chasepacket-render-prod`.
4. **Impact:** Zero data loss — ChasePacket continues functioning normally in Manual Sharing Mode (WhatsApp / Copy Link / `mailto:`), and all packets/files remain intact in Turso (`db_blob`).

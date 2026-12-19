import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';

export const ALLOWED_PUBLIC_EVENTS = new Set([
  'landing_view',
  'seo_page_view',
  'cta_click',
  'pricing_view',
  'docs_view',
  'portal_referral_click'
]);

export function sanitizeRefTag(val) {
  const cleaned = String(val || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return cleaned ? cleaned.slice(0, 40) : 'direct';
}

export async function trackEvent(db, { workspaceId = null, packetId = null, eventName, metadata = {} }) {
  const cleanName = String(eventName || '').slice(0, 64);
  if (!cleanName) return;
  await db.run(
    `INSERT INTO analytics_events (id, workspace_id, packet_id, event_name, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [newId('evt'), workspaceId, packetId, cleanName, JSON.stringify(metadata).slice(0, 1000), new Date().toISOString()]
  );
}

export async function getWorkspaceAnalytics(db, workspaceId, { includePlatformMetrics = false } = {}) {
  const countsRows = await db.all(
    `SELECT event_name, COUNT(*) as cnt FROM analytics_events WHERE workspace_id = ? GROUP BY event_name`,
    [workspaceId]
  );

  const events = {};
  for (const row of countsRows) {
    events[row.event_name] = Number(row.cnt);
  }

  let publicFunnel = {};
  let referralSources = {};
  if (includePlatformMetrics) {
    const publicCountsRows = await db.all(
      `SELECT event_name, COUNT(*) as cnt FROM analytics_events WHERE workspace_id IS NULL GROUP BY event_name`
    );
    for (const row of publicCountsRows) {
      publicFunnel[row.event_name] = Number(row.cnt);
    }

    const refRows = await db.all(
      `SELECT metadata_json FROM analytics_events
       WHERE event_name IN ('landing_view', 'seo_page_view', 'signup')
       ORDER BY created_at DESC LIMIT 500`
    );
    for (const row of refRows) {
      try {
        const meta = JSON.parse(row.metadata_json || '{}');
        const ref = sanitizeRefTag(meta.ref || '');
        if (ref && ref !== 'direct') {
          referralSources[ref] = (referralSources[ref] || 0) + 1;
        }
      } catch {}
    }
  }

  const packetStats = await db.get(
    `SELECT
      COUNT(*) as total_packets,
      SUM(CASE WHEN status IN ('sent', 'in_progress') THEN 1 ELSE 0 END) as active_packets,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_packets,
      SUM(CASE WHEN payment_status = 'paid' THEN payment_amount_cents ELSE 0 END) as tracked_paid_cents,
      SUM(CASE WHEN payment_status = 'pending' THEN payment_amount_cents ELSE 0 END) as tracked_pending_cents
    FROM packets
    WHERE workspace_id = ? AND status != 'archived'`,
    [workspaceId]
  );

  const expiringSoon = await db.all(
    `SELECT pi.id, pi.title, pi.expires_on, p.id as packet_id, p.title as packet_title, c.name as client_name
     FROM packet_items pi
     JOIN packets p ON p.id = pi.packet_id
     JOIN clients c ON c.id = p.client_id
     WHERE pi.workspace_id = ?
       AND pi.item_type = 'expiring_doc'
       AND pi.expires_on IS NOT NULL
       AND pi.expires_on != ''
       AND p.status != 'archived'
     ORDER BY pi.expires_on ASC
     LIMIT 10`,
    [workspaceId]
  );

  const reminderCount = await db.get(
    `SELECT COUNT(*) as total FROM reminder_logs WHERE workspace_id = ?`,
    [workspaceId]
  );

  // Real platform-wide live subscription stats (admin-only; explicitly excludes is_sandbox = 1)
  let actualLiveMrrUsd = 0;
  let liveSucceededTransactions = 0;
  if (includePlatformMetrics) {
    const livePaidWorkspaces = await db.all(
      `SELECT plan FROM workspaces WHERE subscription_status = 'active' AND plan != 'free'`
    );
    const liveSandboxCheck = await db.get(
      `SELECT COUNT(*) as live_tx FROM billing_transactions WHERE status = 'succeeded' AND is_sandbox = 0`
    );
    liveSucceededTransactions = Number(liveSandboxCheck?.live_tx || 0);
    if (liveSucceededTransactions > 0) {
      for (const w of livePaidWorkspaces) {
        actualLiveMrrUsd += PLAN_LIMITS[w.plan]?.monthlyPriceUsd || 0;
      }
    }
  }

  return {
    events,
    publicFunnel,
    referralSources,
    packets: {
      total: Number(packetStats?.total_packets || 0),
      active: Number(packetStats?.active_packets || 0),
      completed: Number(packetStats?.completed_packets || 0),
      completionRatePct: packetStats?.total_packets
        ? Math.round((Number(packetStats.completed_packets || 0) / Number(packetStats.total_packets)) * 100)
        : 0,
      trackedPaidCents: Number(packetStats?.tracked_paid_cents || 0),
      trackedPendingCents: Number(packetStats?.tracked_pending_cents || 0)
    },
    remindersSentOrLogged: Number(reminderCount?.total || 0),
    expiringDocuments: expiringSoon,
    businessActuals: {
      actualLiveMrrUsd,
      liveSucceededTransactions
    }
  };
}

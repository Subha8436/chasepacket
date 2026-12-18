import { newId } from '../db/database.js';

export const ALLOWED_PUBLIC_EVENTS = new Set([
  'landing_view',
  'cta_click',
  'pricing_view',
  'docs_view',
  'portal_referral_click'
]);

export function trackEvent(db, { workspaceId = null, packetId = null, eventName, metadata = {} }) {
  const cleanName = String(eventName || '').slice(0, 64);
  if (!cleanName) return;
  db.prepare(`
    INSERT INTO analytics_events (id, workspace_id, packet_id, event_name, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(newId('evt'), workspaceId, packetId, cleanName, JSON.stringify(metadata).slice(0, 1000), new Date().toISOString());
}

export function getWorkspaceAnalytics(db, workspaceId) {
  const countsRows = db.prepare(`
    SELECT event_name, COUNT(*) as cnt
    FROM analytics_events
    WHERE workspace_id = ?
    GROUP BY event_name
  `).all(workspaceId);

  const events = {};
  for (const row of countsRows) {
    events[row.event_name] = Number(row.cnt);
  }

  const packetStats = db.prepare(`
    SELECT
      COUNT(*) as total_packets,
      SUM(CASE WHEN status IN ('sent', 'in_progress') THEN 1 ELSE 0 END) as active_packets,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_packets,
      SUM(CASE WHEN payment_status = 'paid' THEN payment_amount_cents ELSE 0 END) as tracked_paid_cents,
      SUM(CASE WHEN payment_status = 'pending' THEN payment_amount_cents ELSE 0 END) as tracked_pending_cents
    FROM packets
    WHERE workspace_id = ? AND status != 'archived'
  `).get(workspaceId);

  const expiringSoon = db.prepare(`
    SELECT pi.id, pi.title, pi.expires_on, p.id as packet_id, p.title as packet_title, c.name as client_name
    FROM packet_items pi
    JOIN packets p ON p.id = pi.packet_id
    JOIN clients c ON c.id = p.client_id
    WHERE pi.workspace_id = ?
      AND pi.item_type = 'expiring_doc'
      AND pi.expires_on IS NOT NULL
      AND pi.expires_on != ''
      AND p.status != 'archived'
    ORDER BY pi.expires_on ASC
    LIMIT 10
  `).all(workspaceId);

  const reminderCount = db.prepare(`
    SELECT COUNT(*) as total FROM reminder_logs WHERE workspace_id = ?
  `).get(workspaceId);

  return {
    events,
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
    expiringDocuments: expiringSoon
  };
}

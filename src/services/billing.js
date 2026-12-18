import crypto from 'node:crypto';
import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import { timingSafeStringEqual } from '../lib/security.js';
import { trackEvent } from './analytics.js';

export function verifyWebhookSignature({ provider, rawBody, headers, config }) {
  if (provider === 'sandbox') {
    if (config.billingMode !== 'sandbox' || !config.billingWebhookSecret) return false;
    const sig = String(headers['x-chasepacket-signature'] || '');
    const expected = crypto.createHmac('sha256', config.billingWebhookSecret).update(rawBody).digest('hex');
    return timingSafeStringEqual(sig, expected);
  }
  if (provider === 'razorpay') {
    if (!config.razorpayWebhookSecret) return false;
    const sig = String(headers['x-razorpay-signature'] || '');
    const expected = crypto.createHmac('sha256', config.razorpayWebhookSecret).update(rawBody).digest('hex');
    return timingSafeStringEqual(sig, expected);
  }
  if (provider === 'dodo') {
    if (!config.dodoWebhookSecret) return false;
    const sig = String(headers['webhook-signature'] || '');
    const webhookId = String(headers['webhook-id'] || '');
    const webhookTs = String(headers['webhook-timestamp'] || '');
    if (!sig || !webhookId || !webhookTs) return false;

    const tsSec = Number(webhookTs);
    if (!Number.isFinite(tsSec) || Math.abs(Math.floor(Date.now() / 1000) - tsSec) > 300) {
      return false; // Reject stale/replayed webhooks outside ±5 min window
    }

    const signedPayload = `${webhookId}.${webhookTs}.${rawBody}`;
    const key = config.dodoWebhookSecret.startsWith('whsec_')
      ? Buffer.from(config.dodoWebhookSecret.slice(6), 'base64')
      : Buffer.from(config.dodoWebhookSecret, 'utf8');
    const expected = crypto.createHmac('sha256', key).update(signedPayload).digest('base64');
    return sig.split(' ').some((part) => timingSafeStringEqual(part.replace(/^v1,/, ''), expected));
  }
  return false;
}

export function normalizeWebhookEvent(provider, payload, headers = {}) {
  if (provider === 'razorpay') {
    const eventType = payload.event || '';
    const subEntity = payload.payload?.subscription?.entity || {};
    const payEntity = payload.payload?.payment?.entity || {};
    const notes = subEntity.notes || payEntity.notes || {};
    const map = {
      'subscription.activated': 'subscription.active',
      'subscription.charged': 'payment.succeeded',
      'payment.failed': 'payment.failed',
      'subscription.cancelled': 'subscription.cancelled',
      'subscription.halted': 'subscription.expired',
      'subscription.expired': 'subscription.expired'
    };
    return {
      externalEventId: String(headers['x-razorpay-event-id'] || payload.event_id || `${eventType}:${subEntity.id || payEntity.id || ''}:${payload.created_at || ''}`),
      eventType: map[eventType] || eventType,
      workspaceId: notes.workspace_id || '',
      plan: notes.plan || 'solo',
      subscriptionId: subEntity.id || payEntity.subscription_id || '',
      amountCents: Number(payEntity.amount || 0),
      currency: String(payEntity.currency || 'INR').toUpperCase(),
      periodEnd: subEntity.current_end ? new Date(subEntity.current_end * 1000).toISOString() : null,
      isSandbox: false
    };
  }

  const data = payload.data || payload;
  const meta = data.metadata || payload.metadata || {};
  return {
    externalEventId: String(headers['webhook-id'] || payload.id || payload.event_id || data.payment_id || ''),
    eventType: String(payload.type || payload.event_type || ''),
    workspaceId: String(meta.workspace_id || payload.workspace_id || ''),
    plan: String(meta.plan || payload.plan || 'solo'),
    subscriptionId: String(data.subscription_id || payload.subscription_id || ''),
    amountCents: Number(data.total_amount ?? data.amount_cents ?? 0),
    currency: String(data.currency || payload.currency || 'USD').toUpperCase(),
    periodEnd: data.next_billing_date || payload.current_period_end || null,
    isSandbox: Boolean(provider === 'sandbox' || payload.is_sandbox || payload.is_live === false)
  };
}

export async function processBillingWebhook({ db, provider, rawBody, headers, config }) {
  const validSig = verifyWebhookSignature({ provider, rawBody, headers, config });
  if (!validSig) {
    throw Object.assign(new Error('Invalid webhook signature.'), { statusCode: 401, code: 'INVALID_SIGNATURE' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw Object.assign(new Error('Invalid JSON webhook payload.'), { statusCode: 400 });
  }

  const evt = normalizeWebhookEvent(provider, payload, headers);
  if (!evt.externalEventId || !evt.workspaceId) {
    throw Object.assign(new Error('Missing externalEventId or workspace_id in webhook.'), { statusCode: 400 });
  }

  const workspace = await db.get(`SELECT * FROM workspaces WHERE id = ?`, [evt.workspaceId]);
  if (!workspace) {
    throw Object.assign(new Error('Target workspace not found.'), { statusCode: 404 });
  }

  const targetPlan = PLAN_LIMITS[evt.plan] ? evt.plan : (workspace.plan !== 'free' ? workspace.plan : 'solo');
  const nowIso = new Date().toISOString();

  const txResult = await db.transaction(async (tx) => {
    const ins = await tx.run(
      `INSERT OR IGNORE INTO webhook_events (id, provider, external_event_id, event_type, processed_at) VALUES (?, ?, ?, ?, ?)`,
      [newId('whe'), provider, evt.externalEventId, evt.eventType, nowIso]
    );
    if (ins.changes === 0) {
      return { duplicate: true };
    }

    const currentWs = await tx.get(`SELECT * FROM workspaces WHERE id = ?`, [workspace.id]);
    let effectivePlan = currentWs.plan;

    if (evt.eventType === 'subscription.active' || evt.eventType === 'payment.succeeded') {
      // Do not resurrect an expired/cancelled older subscription on stale payment.succeeded
      const isStaleRenewal =
        evt.eventType === 'payment.succeeded' &&
        (currentWs.subscription_status === 'expired' || currentWs.subscription_status === 'cancelled') &&
        evt.subscriptionId &&
        currentWs.subscription_id === evt.subscriptionId;

      if (!isStaleRenewal) {
        effectivePlan = targetPlan;
        await tx.run(
          `UPDATE workspaces
           SET plan = ?, subscription_status = 'active', subscription_provider = ?, subscription_id = ?, current_period_end = ?
           WHERE id = ?`,
          [targetPlan, provider, evt.subscriptionId || currentWs.subscription_id, evt.periodEnd, workspace.id]
        );
      }
      await tx.run(
        `INSERT INTO billing_transactions (id, workspace_id, provider, external_event_id, external_subscription_id, plan, amount_cents, currency, status, is_sandbox, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'succeeded', ?, ?, ?)`,
        [newId('btx'), workspace.id, provider, evt.externalEventId, evt.subscriptionId, targetPlan, evt.amountCents, evt.currency, evt.isSandbox ? 1 : 0, JSON.stringify({ eventType: evt.eventType }), nowIso]
      );
    } else if (evt.eventType === 'payment.failed') {
      await tx.run(
        `UPDATE workspaces SET subscription_status = 'past_due', subscription_provider = ? WHERE id = ?`,
        [provider, workspace.id]
      );
      await tx.run(
        `INSERT INTO billing_transactions (id, workspace_id, provider, external_event_id, external_subscription_id, plan, amount_cents, currency, status, is_sandbox, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'failed', ?, ?, ?)`,
        [newId('btx'), workspace.id, provider, evt.externalEventId, evt.subscriptionId, targetPlan, evt.amountCents, evt.currency, evt.isSandbox ? 1 : 0, JSON.stringify({ eventType: evt.eventType }), nowIso]
      );
    } else if (evt.eventType === 'subscription.cancelled') {
      await tx.run(
        `UPDATE workspaces SET subscription_status = 'cancelled' WHERE id = ?`,
        [workspace.id]
      );
    } else if (evt.eventType === 'subscription.expired') {
      effectivePlan = 'free';
      await tx.run(
        `UPDATE workspaces SET plan = 'free', subscription_status = 'expired', current_period_end = ? WHERE id = ?`,
        [nowIso, workspace.id]
      );
    }

    return { duplicate: false, effectivePlan };
  });

  if (txResult.duplicate) {
    return { ok: true, duplicate: true, eventType: evt.eventType };
  }

  await trackEvent(db, {
    workspaceId: workspace.id,
    eventName: evt.eventType.replace('.', '_'),
    metadata: { provider, plan: txResult.effectivePlan, isSandbox: evt.isSandbox }
  });

  return { ok: true, duplicate: false, eventType: evt.eventType, plan: txResult.effectivePlan };
}

export async function createCheckoutSession({ config, workspace, user, targetPlan, currency = 'USD' }) {
  if (!PLAN_LIMITS[targetPlan] || targetPlan === 'free') {
    throw Object.assign(new Error('Select a paid plan (solo, studio, or firm).'), { statusCode: 400 });
  }

  if (config.billingMode === 'dodo' && config.dodoApiKey) {
    const productEnv = process.env[`DODO_PRODUCT_${targetPlan.toUpperCase()}`];
    if (!productEnv) {
      throw Object.assign(new Error(`Missing DODO_PRODUCT_${targetPlan.toUpperCase()} environment variable.`), { statusCode: 503 });
    }
    const resp = await fetch('https://live.dodopayments.com/checkouts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.dodoApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productEnv, quantity: 1 }],
        customer: { email: user.email, name: user.full_name },
        metadata: { workspace_id: workspace.id, plan: targetPlan },
        return_url: `${config.appBaseUrl}/app?billing=return`
      }),
      signal: AbortSignal.timeout(15000)
    });
    const out = await resp.json().catch(() => ({}));
    if (!resp.ok || !out.checkout_url) {
      throw Object.assign(new Error(out.message || 'Dodo checkout creation failed.'), { statusCode: 502 });
    }
    return { mode: 'dodo', checkoutUrl: out.checkout_url };
  }

  if (config.billingMode === 'razorpay' && config.razorpayKeyId && config.razorpayKeySecret) {
    const planEnv = process.env[`RAZORPAY_PLAN_${targetPlan.toUpperCase()}`];
    if (!planEnv) {
      throw Object.assign(new Error(`Missing RAZORPAY_PLAN_${targetPlan.toUpperCase()} environment variable.`), { statusCode: 503 });
    }
    const basicAuth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        plan_id: planEnv,
        total_count: 120,
        customer_notify: 1,
        notes: { workspace_id: workspace.id, plan: targetPlan }
      }),
      signal: AbortSignal.timeout(15000)
    });
    const out = await resp.json().catch(() => ({}));
    if (!resp.ok || !out.short_url) {
      throw Object.assign(new Error(out.error?.description || 'Razorpay subscription creation failed.'), { statusCode: 502 });
    }
    return { mode: 'razorpay', checkoutUrl: out.short_url };
  }

  throw Object.assign(
    new Error(`Live billing requires owner-configured Dodo Payments or Razorpay credentials (current mode: ${config.billingMode}, currency option: ${currency}).`),
    { statusCode: 402, code: 'BILLING_PROVIDER_REQUIRED' }
  );
}

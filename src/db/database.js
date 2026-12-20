import fs from 'node:fs';
import { createDbAdapter } from './adapter.js';
import { randomHex } from '../lib/security.js';

const PRESET_TEMPLATES = [
  {
    id: 'tpl_india_gst_monthly',
    name: 'India GST & Monthly Bookkeeping Kit',
    category: 'Accounting & Tax (India — Primary)',
    description: 'Collect sales/purchase invoices, bank statements, PAN/GST certificate, TDS workings, and client sign-off.',
    items: [
      { title: 'Monthly Bank Statement (PDF)', instructions: 'Upload full current-account statement PDF covering the filing month.', item_type: 'file', required: true },
      { title: 'Sales & Purchase Invoices (Zip/PDF)', instructions: 'Include B2B/B2C tax invoices and credit notes for GSTR-1/3B reconciliation.', item_type: 'file', required: true },
      { title: 'PAN & GST Registration Certificate', instructions: 'Required for first-time onboarding only.', item_type: 'file', required: false },
      { title: 'Expense / TDS Notes', instructions: 'Mention any cash expenses, advance payments, or pending vendor bills.', item_type: 'text', required: false },
      { title: 'Monthly Filing Approval Sign-Off', instructions: 'Type your full name to confirm uploaded records are complete for filing.', item_type: 'signoff', required: true }
    ]
  },
  {
    id: 'tpl_bookkeeping_monthly',
    name: 'Bookkeeping & Tax Onboarding Kit (US)',
    category: 'Accounting & Tax (US — Secondary)',
    description: 'Secondary US template: W-9, prior-year tax return, bank/CC statements, payroll summary, and engagement sign-off.',
    items: [
      { title: 'Signed Form W-9 / Tax ID', instructions: 'Upload signed PDF or photo of completed W-9.', item_type: 'file', required: true },
      { title: 'Last 3 Months Business Bank Statements', instructions: 'PDF exports directly from your bank portal.', item_type: 'file', required: true },
      { title: 'Prior Year Federal Tax Return', instructions: 'Optional if switching bookkeepers mid-year.', item_type: 'file', required: false },
      { title: 'Accounting Software & Entity Details', instructions: 'Confirm legal business name, EIN, and fiscal year end.', item_type: 'text', required: true },
      { title: 'Engagement Scope & Monthly Retainer Sign-Off', instructions: 'Type your full name to authorize monthly bookkeeping scope.', item_type: 'signoff', required: true }
    ]
  },
  {
    id: 'tpl_agency_website',
    name: 'Website & Brand Launch Intake Pack',
    category: 'Creative Agency',
    description: 'Everything needed to kick off a website sprint: brand kit, copy, domain access, and scope approval.',
    items: [
      { title: 'Vector Logo & Brand Guidelines', instructions: 'Upload PNG, JPG, or brand PDF.', item_type: 'file', required: true },
      { title: 'Homepage & About Copy Document', instructions: 'Upload DOCX/PDF or text document.', item_type: 'file', required: true },
      { title: 'Domain Registrar & Hosting Provider', instructions: 'Share registrar name (e.g., Cloudflare, Namecheap) and technical contact.', item_type: 'text', required: true },
      { title: 'Project Scope & Milestone Deposit Approval', instructions: 'Confirm deliverables and 50% deposit authorization.', item_type: 'signoff', required: true }
    ]
  },
  {
    id: 'tpl_contractor_compliance',
    name: 'Subcontractor Compliance & COI Pack',
    category: 'Contractors & Property',
    description: 'Zero-login vendor onboarding with Certificate of Insurance expiration tracking and W-9 collection.',
    items: [
      { title: 'Certificate of Insurance (ACORD 25)', instructions: 'Upload current COI PDF and enter policy expiration date.', item_type: 'expiring_doc', required: true },
      { title: 'Completed W-9 Form', instructions: 'Required before first payout.', item_type: 'file', required: true },
      { title: 'Trade License / State Registration', instructions: 'Upload active trade license and expiration date.', item_type: 'expiring_doc', required: false },
      { title: 'Safety & Lien Waiver Terms Sign-Off', instructions: 'Acknowledge site compliance terms.', item_type: 'signoff', required: true }
    ]
  },
  {
    id: 'tpl_consultant_discovery',
    name: 'Advisory & Consulting Kickoff Pack',
    category: 'Consulting & Legal',
    description: 'Fast intake for independent consultants: NDA/engagement sign-off, briefing deck, and kickoff goals.',
    items: [
      { title: 'Primary Goals & Bottlenecks (90-Day Horizon)', instructions: 'List top 3 outcomes you want from this engagement.', item_type: 'text', required: true },
      { title: 'Supporting Context / Financials / Pitch Deck', instructions: 'Upload relevant PDF or spreadsheet.', item_type: 'file', required: false },
      { title: 'Confidentiality & Scope Sign-Off', instructions: 'Type full name to confirm engagement terms.', item_type: 'signoff', required: true }
    ]
  }
];

export async function initDatabase(config) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (config.storageDriver === 'local') {
    fs.mkdirSync(config.uploadsDir, { recursive: true });
  }

  const db = createDbAdapter(config);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      brand_color TEXT NOT NULL DEFAULT '#0D9488',
      subscription_status TEXT NOT NULL DEFAULT 'free',
      subscription_provider TEXT NOT NULL DEFAULT '',
      subscription_id TEXT NOT NULL DEFAULT '',
      current_period_end TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS packets (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      portal_token TEXT NOT NULL UNIQUE,
      pin_hash TEXT,
      status TEXT NOT NULL DEFAULT 'sent',
      due_date TEXT,
      reminder_cadence_json TEXT NOT NULL DEFAULT '[3,0,-3,-7]',
      next_reminder_at TEXT,
      payment_url TEXT NOT NULL DEFAULT '',
      payment_amount_cents INTEGER NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'none',
      payment_reference TEXT NOT NULL DEFAULT '',
      scope_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      packet_id TEXT NOT NULL REFERENCES packets(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      storage_driver TEXT NOT NULL DEFAULT 'local',
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS file_blobs (
      file_id TEXT PRIMARY KEY REFERENCES uploaded_files(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      data_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS packet_items (
      id TEXT PRIMARY KEY,
      packet_id TEXT NOT NULL REFERENCES packets(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      item_type TEXT NOT NULL DEFAULT 'file',
      required INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      response_text TEXT NOT NULL DEFAULT '',
      file_id TEXT REFERENCES uploaded_files(id) ON DELETE SET NULL,
      expires_on TEXT,
      reviewer_note TEXT NOT NULL DEFAULT '',
      submitted_ip TEXT NOT NULL DEFAULT '',
      submitted_at TEXT,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS reminder_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      packet_id TEXT NOT NULL REFERENCES packets(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      delivery_status TEXT NOT NULL,
      triggered_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS billing_transactions (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      external_event_id TEXT NOT NULL,
      external_subscription_id TEXT NOT NULL DEFAULT '',
      plan TEXT NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL,
      is_sandbox INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      external_event_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      processed_at TEXT NOT NULL,
      UNIQUE(provider, external_event_id)
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      workspace_id TEXT,
      packet_id TEXT,
      event_name TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_packets_workspace ON packets(workspace_id, status);
    CREATE INDEX IF NOT EXISTS idx_packets_token ON packets(portal_token);
    CREATE INDEX IF NOT EXISTS idx_packet_items_packet ON packet_items(packet_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_reminder_logs_ws ON reminder_logs(workspace_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_analytics_ws ON analytics_events(workspace_id, event_name, created_at);
    CREATE INDEX IF NOT EXISTS idx_billing_tx_ws ON billing_transactions(workspace_id, created_at);
  `);

  const now = new Date().toISOString();
  for (const tpl of PRESET_TEMPLATES) {
    await db.run(
      `INSERT OR IGNORE INTO templates (id, workspace_id, name, category, description, items_json, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?)`,
      [tpl.id, tpl.name, tpl.category, tpl.description, JSON.stringify(tpl.items), now]
    );
  }

  return db;
}

export function newId(prefix) {
  return `${prefix}_${randomHex(8)}`;
}

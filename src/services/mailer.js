import net from 'node:net';
import tls from 'node:tls';

function sanitizeHeaderValue(val) {
  return String(val || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();
}

function sanitizeSmtpAddress(val) {
  const raw = sanitizeHeaderValue(val);
  const extracted = raw.match(/<([^<>\s@]+@[^<>\s@]+)>/)?.[1] || raw;
  return extracted.replace(/[<>,\s"']/g, '');
}

function readSmtpResponse(socket) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        const line = lines[i];
        if (/^\d{3} /.test(line)) {
          cleanup();
          resolve({ code: Number(line.slice(0, 3)), message: buffer.trim() });
          return;
        }
      }
    };
    const onErr = (err) => {
      cleanup();
      reject(err);
    };
    const onTimeout = () => {
      cleanup();
      socket.destroy();
      reject(new Error('SMTP socket timed out.'));
    };
    const onClose = () => {
      cleanup();
      reject(new Error('SMTP connection closed unexpectedly.'));
    };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onErr);
      socket.off('timeout', onTimeout);
      socket.off('close', onClose);
    };
    socket.on('data', onData);
    socket.on('error', onErr);
    socket.on('timeout', onTimeout);
    socket.on('close', onClose);
  });
}

async function sendSmtpCommand(socket, cmd, expectedCodes) {
  if (cmd !== null) {
    socket.write(`${cmd}\r\n`);
  }
  const resp = await readSmtpResponse(socket);
  if (!expectedCodes.includes(resp.code)) {
    throw new Error(`SMTP error (${resp.code}): ${resp.message}`);
  }
  return resp;
}

/**
 * Zero-dependency SMTP client supporting TLS (465) and STARTTLS (587) with AUTH PLAIN.
 */
async function sendViaSmtp({ host, port, user, pass, secure, from, to, replyTo = '', subject, text }) {
  let socket = secure
    ? tls.connect({ host, port, servername: host, timeout: 15000 })
    : net.connect({ host, port, timeout: 15000 });

  const keepAliveErr = () => {};
  socket.on('error', keepAliveErr);
  socket.on('timeout', () => socket.destroy());

  await new Promise((resolve, reject) => {
    const event = secure ? 'secureConnect' : 'connect';
    const onConnect = () => {
      socket.off('error', onErr);
      resolve();
    };
    const onErr = (err) => {
      socket.off(event, onConnect);
      reject(err);
    };
    socket.once(event, onConnect);
    socket.once('error', onErr);
  });

  try {
    await sendSmtpCommand(socket, null, [220]);
    await sendSmtpCommand(socket, 'EHLO chasepacket.local', [250]);

    if (!secure) {
      await sendSmtpCommand(socket, 'STARTTLS', [220]);
      socket = await new Promise((resolve, reject) => {
        const tlsSock = tls.connect({ socket, servername: host, timeout: 15000 }, () => resolve(tlsSock));
        tlsSock.once('error', reject);
      });
      socket.on('error', keepAliveErr);
      socket.on('timeout', () => socket.destroy());
      await sendSmtpCommand(socket, 'EHLO chasepacket.local', [250]);
    }

    if (user && pass) {
      const plainToken = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
      await sendSmtpCommand(socket, `AUTH PLAIN ${plainToken}`, [235]);
    }

    const fromAddr = sanitizeSmtpAddress(from);
    const toAddr = sanitizeSmtpAddress(to);
    if (!fromAddr || !toAddr) {
      throw new Error('Invalid SMTP sender or recipient email address.');
    }
    await sendSmtpCommand(socket, `MAIL FROM:<${fromAddr}>`, [250]);
    await sendSmtpCommand(socket, `RCPT TO:<${toAddr}>`, [250, 251]);
    await sendSmtpCommand(socket, 'DATA', [354]);

    const safeSubject = sanitizeHeaderValue(subject);
    const normalizedBody = String(text || '')
      .replace(/\r\n|\r|\n/g, '\r\n')
      .replace(/^\./gm, '..');

    const safeReplyTo = sanitizeSmtpAddress(replyTo);
    const rawMime = [
      `From: <${fromAddr}>`,
      `To: <${toAddr}>`,
      ...(safeReplyTo ? [`Reply-To: <${safeReplyTo}>`] : []),
      `Subject: ${safeSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=utf-8`,
      ``,
      normalizedBody,
      `.`
    ].join('\r\n');

    const dataResp = await sendSmtpCommand(socket, rawMime, [250]);
    try { await sendSmtpCommand(socket, 'QUIT', [221]); } catch {}
    return { ok: true, provider: 'smtp', info: dataResp.message };
  } finally {
    socket.destroy();
  }
}

function redactSecrets(text, config) {
  let out = String(text || '');
  for (const secret of [config?.brevoApiKey, config?.resendApiKey, config?.smtpPass]) {
    if (secret && String(secret).length >= 6) {
      out = out.split(String(secret)).join('[REDACTED]');
    }
  }
  return out;
}

function isUsableEmail(addr) {
  return Boolean(addr && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(addr) && !addr.toLowerCase().endsWith('.local'));
}

export function getActiveEmailProvider(config) {
  if (config?.emailEnabled === false) return 'outbox_audit_mode';
  if (config?.resendApiKey) return 'resend';
  if (config?.brevoApiKey) return 'brevo';
  if (config?.smtpHost) return 'smtp';
  return 'outbox_audit_mode';
}

export function resolveReplyToAddress(config, explicitReplyTo = '') {
  const candidate = sanitizeSmtpAddress(explicitReplyTo || config?.supportEmail || '');
  if (!isUsableEmail(candidate)) return '';
  return candidate;
}

export async function sendTransactionalEmail({ config, to, subject, text, replyTo = '', fetchImpl = globalThis.fetch }) {
  const provider = getActiveEmailProvider(config);
  const safeFrom = sanitizeSmtpAddress(config?.fromEmail || '');
  const safeTo = sanitizeSmtpAddress(to);
  const safeSubject = sanitizeHeaderValue(subject);
  const safeReplyTo = resolveReplyToAddress(config, replyTo);

  if (provider === 'outbox_audit_mode') {
    const reason = config?.emailEnabled === false
      ? 'Email disabled by EMAIL_ENABLED=false kill-switch'
      : 'No email API/SMTP configured';
    return { channel: 'outbox_log', provider: 'outbox_audit_mode', deliveryStatus: 'logged_no_provider', detail: reason };
  }

  if (!isUsableEmail(safeTo)) {
    return { channel: 'email', provider, deliveryStatus: 'failed', detail: 'Invalid recipient email address.' };
  }
  if ((provider === 'brevo' || provider === 'resend') && !isUsableEmail(safeFrom)) {
    return { channel: 'email', provider, deliveryStatus: 'failed', detail: 'FROM_EMAIL must be a valid authenticated non-.local address.' };
  }

  if (provider === 'resend') {
    try {
      const payload = { from: safeFrom, to: [safeTo], subject: safeSubject, text: String(text || '') };
      if (safeReplyTo) payload.reply_to = safeReplyTo;
      const resp = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000)
      });
      const rawBody = await resp.text().catch(() => '');
      const detail = redactSecrets(rawBody, config).slice(0, 200);
      if (!resp.ok) {
        console.warn(`[Mailer:resend] HTTP ${resp.status} delivery failed`);
        return { channel: 'email', provider: 'resend', deliveryStatus: 'failed', detail: `HTTP ${resp.status}: ${detail}` };
      }
      let messageId = '';
      try { messageId = String(JSON.parse(rawBody)?.id || ''); } catch {}
      return { channel: 'email', provider: 'resend', deliveryStatus: 'sent', messageId, detail: messageId || detail };
    } catch (err) {
      const msg = redactSecrets(err?.message || 'Unknown error', config).slice(0, 200);
      console.warn(`[Mailer:resend] Request error: ${msg}`);
      return { channel: 'email', provider: 'resend', deliveryStatus: 'failed', detail: msg };
    }
  }

  if (provider === 'brevo') {
    try {
      const payload = {
        sender: { email: safeFrom, name: 'ChasePacket' },
        to: [{ email: safeTo }],
        subject: safeSubject,
        textContent: String(text || '')
      };
      if (safeReplyTo) payload.replyTo = { email: safeReplyTo, name: 'ChasePacket Support' };
      const resp = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': config.brevoApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000)
      });
      const rawBody = await resp.text().catch(() => '');
      const detail = redactSecrets(rawBody, config).slice(0, 200);
      if (!resp.ok) {
        console.warn(`[Mailer:brevo] HTTP ${resp.status} delivery failed`);
        return { channel: 'email', provider: 'brevo', deliveryStatus: 'failed', detail: `HTTP ${resp.status}: ${detail}` };
      }
      let messageId = '';
      try { messageId = String(JSON.parse(rawBody)?.messageId || ''); } catch {}
      return { channel: 'email', provider: 'brevo', deliveryStatus: 'sent', messageId, detail: messageId || detail };
    } catch (err) {
      const msg = redactSecrets(err?.message || 'Unknown error', config).slice(0, 200);
      console.warn(`[Mailer:brevo] Request error: ${msg}`);
      return { channel: 'email', provider: 'brevo', deliveryStatus: 'failed', detail: msg };
    }
  }

  if (provider === 'smtp') {
    try {
      const res = await sendViaSmtp({
        host: config.smtpHost,
        port: config.smtpPort,
        user: config.smtpUser,
        pass: config.smtpPass,
        secure: config.smtpSecure,
        from: safeFrom || config.fromEmail,
        to: safeTo,
        replyTo: safeReplyTo,
        subject: safeSubject,
        text
      });
      return { channel: 'email', provider: 'smtp', deliveryStatus: 'sent', detail: res.info };
    } catch (err) {
      const msg = redactSecrets(err?.message || 'Unknown error', config).slice(0, 200);
      console.warn(`[Mailer:smtp] Delivery error: ${msg}`);
      return { channel: 'email', provider: 'smtp', deliveryStatus: 'failed', detail: msg };
    }
  }

  return { channel: 'outbox_log', provider: 'outbox_audit_mode', deliveryStatus: 'logged_no_provider', detail: 'No email API/SMTP configured' };
}

/**
 * Narrowly scoped single test-email helper strictly locked to config.adminEmail.
 * Temporarily enables sending only inside a local config clone without changing
 * global EMAIL_ENABLED=false or any customer/invite/reminder flow.
 */
export async function sendControlledTestEmail({ config, fetchImpl = globalThis.fetch }) {
  const recipient = sanitizeSmtpAddress(config?.adminEmail || '');
  if (!isUsableEmail(recipient)) {
    return {
      channel: 'email',
      provider: 'none',
      deliveryStatus: 'failed',
      recipient: '',
      messageId: '',
      detail: 'ADMIN_EMAIL must be configured with a valid non-.local email address.'
    };
  }

  const testConfig = { ...config, emailEnabled: true };
  const provider = getActiveEmailProvider(testConfig);
  if (provider === 'outbox_audit_mode') {
    return {
      channel: 'outbox_log',
      provider: 'outbox_audit_mode',
      deliveryStatus: 'failed',
      recipient,
      messageId: '',
      detail: 'No email provider credentials are configured.'
    };
  }

  const res = await sendTransactionalEmail({
    config: testConfig,
    to: recipient,
    replyTo: config?.supportEmail || '',
    subject: '[ChasePacket Test] Controlled transactional email verification',
    text: [
      'This is a single controlled verification email sent from ChasePacket.',
      '',
      `Provider: ${provider}`,
      `From: ${config?.fromEmail || ''}`,
      `Reply-To: ${resolveReplyToAddress(config) || '(none)'}`,
      `Global EMAIL_ENABLED remains: ${config?.emailEnabled !== false ? 'true' : 'false'}`,
      `Timestamp (UTC): ${new Date().toISOString()}`,
      '',
      'No customer notifications, invitations, or reminders are enabled by this test.'
    ].join('\n'),
    fetchImpl
  });

  return { ...res, recipient, messageId: res.messageId || '' };
}

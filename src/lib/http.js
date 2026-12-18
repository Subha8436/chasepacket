export function applySecurityHeaders(res, { isHtml = false } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isHtml) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    );
  }
}

export function sendJson(res, status, payload, extraHeaders = {}) {
  applySecurityHeaders(res, { isHtml: false });
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

export function sendError(res, status, message, code = 'ERROR', extraHeaders = {}) {
  sendJson(res, status, { ok: false, error: message, code }, extraHeaders);
}

export function buildCookie(name, value, { maxAgeSec, httpOnly = true, sameSite = 'Lax', path = '/', secure = false } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (typeof maxAgeSec === 'number') parts.push(`Max-Age=${maxAgeSec}`);
  return parts.join('; ');
}

export async function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export async function readJsonBody(req, maxBytes = 256 * 1024) {
  const buf = await readRawBody(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON payload.');
    err.statusCode = 400;
    throw err;
  }
}

/**
 * Parse multipart/form-data safely preserving binary file buffers.
 */
export async function readMultipartBody(req, maxBytes = 11 * 1024 * 1024) {
  const contentType = req.headers['content-type'] || '';
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    const err = new Error('Missing multipart boundary.');
    err.statusCode = 400;
    throw err;
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const raw = await readRawBody(req, maxBytes);

  const delimiter = Buffer.from(`--${boundary}`);
  const fields = {};
  const files = [];

  let start = raw.indexOf(delimiter);
  while (start !== -1) {
    start += delimiter.length;
    if (raw.subarray(start, start + 2).equals(Buffer.from('--'))) break;
    if (raw.subarray(start, start + 2).equals(Buffer.from('\r\n'))) start += 2;

    const nextBoundary = raw.indexOf(delimiter, start);
    if (nextBoundary === -1) break;

    let partBuf = raw.subarray(start, nextBoundary);
    if (partBuf.length >= 2 && partBuf.subarray(partBuf.length - 2).equals(Buffer.from('\r\n'))) {
      partBuf = partBuf.subarray(0, partBuf.length - 2);
    }

    const headerEnd = partBuf.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) {
      start = nextBoundary;
      continue;
    }

    const headerText = partBuf.subarray(0, headerEnd).toString('utf8');
    const bodyBuf = partBuf.subarray(headerEnd + 4);

    // Anchor on parameter boundary so filename="..." cannot shadow name="..."
    const nameMatch = headerText.match(/(?:^|[;\s])name="([^"]+)"/i);
    const fileMatch = headerText.match(/(?:^|[;\s])filename="([^"]*)"/i);
    const mimeMatch = headerText.match(/content-type:\s*([^\r\n]+)/i);

    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (fileMatch) {
        // Ignore unselected empty file inputs sent by browser FormData
        if (fileMatch[1] !== '' || bodyBuf.length > 0) {
          files.push({
            fieldName,
            filename: fileMatch[1],
            mimeType: mimeMatch ? mimeMatch[1].trim() : 'application/octet-stream',
            buffer: bodyBuf
          });
        }
      } else {
        fields[fieldName] = bodyBuf.toString('utf8');
      }
    }
    start = nextBoundary;
  }

  return { fields, files };
}

export function getClientIp(req, { trustProxy = false } = {}) {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

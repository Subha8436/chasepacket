import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/**
 * Local SQLite adapter backed by Node's built-in node:sqlite DatabaseSync.
 * Uses an async mutex queue so concurrent async transactions never interleave.
 */
export class LocalSqliteAdapter {
  constructor(dbPath) {
    this.driver = 'sqlite_local';
    this.raw = new DatabaseSync(dbPath);
    this.raw.exec('PRAGMA journal_mode = WAL;');
    this.raw.exec('PRAGMA foreign_keys = ON;');
    this._txLock = Promise.resolve();
    this._inTx = false;
  }

  async exec(sql) {
    this.raw.exec(sql);
  }

  async get(sql, params = []) {
    return this.raw.prepare(sql).get(...params) || null;
  }

  async all(sql, params = []) {
    return this.raw.prepare(sql).all(...params);
  }

  async run(sql, params = []) {
    const info = this.raw.prepare(sql).run(...params);
    return { changes: Number(info?.changes || 0), lastInsertRowid: info?.lastInsertRowid ?? null };
  }

  async transaction(fn) {
    if (this._inTx) {
      return fn(this);
    }
    let release;
    const prev = this._txLock;
    this._txLock = new Promise((resolve) => {
      release = resolve;
    });
    await prev;
    this._inTx = true;
    this.raw.exec('BEGIN');
    try {
      const result = await fn(this);
      this.raw.exec('COMMIT');
      return result;
    } catch (err) {
      try { this.raw.exec('ROLLBACK'); } catch {}
      throw err;
    } finally {
      this._inTx = false;
      release();
    }
  }

  close() {
    this.raw.close();
  }
}

function encodeTursoArg(val) {
  if (val === null || val === undefined) return { type: 'null' };
  if (typeof val === 'bigint') return { type: 'integer', value: String(val) };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { type: 'null' };
    return Number.isInteger(val)
      ? { type: 'integer', value: String(val) }
      : { type: 'float', value: val };
  }
  if (typeof val === 'boolean') return { type: 'integer', value: val ? '1' : '0' };
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    return { type: 'blob', base64: Buffer.from(val).toString('base64') };
  }
  return { type: 'text', value: String(val) };
}

function decodeTursoCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  if (cell.type === 'blob') return Buffer.from(cell.base64 || '', 'base64');
  return cell.value ?? null;
}

function decodeTursoRows(resultObj) {
  const cols = (resultObj?.cols || []).map((c) => c.name);
  const rows = resultObj?.rows || [];
  return rows.map((row) => {
    const obj = {};
    for (let i = 0; i < cols.length; i++) {
      obj[cols[i]] = decodeTursoCell(row[i]);
    }
    return obj;
  });
}

function splitSqlStatements(sql) {
  const out = [];
  let current = '';
  let inSingle = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === ';' && !inSingle) {
      const trimmed = current.trim();
      if (trimmed) out.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) out.push(tail);
  return out;
}

/**
 * Persistent remote libSQL / Turso adapter over HTTPS Hrana v2 pipeline API.
 */
export class TursoHttpAdapter {
  constructor({ url, authToken }) {
    this.driver = 'turso_http';
    this.baseUrl = url.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '');
    this.authToken = authToken;
  }

  async _pipeline(requests, baton = null) {
    const resp = await fetch(`${this.baseUrl}/v2/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ baton, requests }),
      signal: AbortSignal.timeout(15000)
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`Turso HTTP ${resp.status}: ${txt.slice(0, 200)}`);
    }
    const json = await resp.json();
    for (const item of json.results || []) {
      if (item.type === 'error') {
        throw new Error(`Turso SQL error: ${item.error?.message || 'unknown'}`);
      }
    }
    return json;
  }

  async _execute(sql, params = [], baton = null, closeAfter = true) {
    const requests = [{ type: 'execute', stmt: { sql, args: params.map(encodeTursoArg) } }];
    if (closeAfter) requests.push({ type: 'close' });
    const res = await this._pipeline(requests, baton);
    return {
      baton: res.baton || null,
      result: res.results?.[0]?.response?.result || {}
    };
  }

  async exec(sql) {
    const statements = splitSqlStatements(sql);
    if (statements.length === 0) return;
    const requests = statements.map((stmtSql) => ({ type: 'execute', stmt: { sql: stmtSql, args: [] } }));
    requests.push({ type: 'close' });
    await this._pipeline(requests);
  }

  async get(sql, params = []) {
    const { result } = await this._execute(sql, params);
    const rows = decodeTursoRows(result);
    return rows[0] || null;
  }

  async all(sql, params = []) {
    const { result } = await this._execute(sql, params);
    return decodeTursoRows(result);
  }

  async run(sql, params = []) {
    const { result } = await this._execute(sql, params);
    return {
      changes: Number(result?.affected_row_count || 0),
      lastInsertRowid: result?.last_insert_rowid ?? null
    };
  }

  async transaction(fn) {
    const begin = await this._execute('BEGIN', [], null, false);
    let baton = begin.baton;
    const tx = {
      driver: this.driver,
      get: async (sql, params = []) => {
        const res = await this._execute(sql, params, baton, false);
        baton = res.baton || baton;
        return decodeTursoRows(res.result)[0] || null;
      },
      all: async (sql, params = []) => {
        const res = await this._execute(sql, params, baton, false);
        baton = res.baton || baton;
        return decodeTursoRows(res.result);
      },
      run: async (sql, params = []) => {
        const res = await this._execute(sql, params, baton, false);
        baton = res.baton || baton;
        return {
          changes: Number(res.result?.affected_row_count || 0),
          lastInsertRowid: res.result?.last_insert_rowid ?? null
        };
      },
      exec: async (sql) => {
        for (const s of splitSqlStatements(sql)) {
          const res = await this._execute(s, [], baton, false);
          baton = res.baton || baton;
        }
      },
      transaction: async (nestedFn) => nestedFn(tx)
    };
    try {
      const out = await fn(tx);
      await this._execute('COMMIT', [], baton, true);
      return out;
    } catch (err) {
      try { await this._execute('ROLLBACK', [], baton, true); } catch {}
      throw err;
    }
  }

  close() {}
}

export function createDbAdapter(config) {
  if (config.tursoDatabaseUrl && config.tursoAuthToken) {
    return new TursoHttpAdapter({
      url: config.tursoDatabaseUrl,
      authToken: config.tursoAuthToken
    });
  }
  fs.mkdirSync(config.dataDir, { recursive: true });
  return new LocalSqliteAdapter(config.dbPath);
}

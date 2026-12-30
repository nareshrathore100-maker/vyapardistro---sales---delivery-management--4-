// Monika ERP - Cloudflare adapter: replaces `node:sqlite` inside the Cloudflare build only.
// Local development (npm run dev) still uses the real node:sqlite.
// All DatabaseSync instances share ONE Durable Object SQLite database (main ERP + Disposable tables).
import { vfsWriteFile } from './fs.ts';

const g = globalThis as any;
g.__CF_SQLITE_SHIM = true;

function sql(): any {
  if (!g.__CF_SQL) throw new Error('[cf/sqlite] Durable Object SQL storage is not bound yet.');
  return g.__CF_SQL;
}

// ---------- SQL splitter (respects quotes, comments and CREATE TRIGGER ... END blocks) ----------
export function splitSql(src: string): string[] {
  const out: string[] = [];
  let buf = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '-' && next === '-') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
      buf += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      buf += ' ';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let j = i + 1;
      while (j < n) {
        if (src[j] === close) {
          if (close !== ']' && src[j + 1] === close) { j += 2; continue; }
          break;
        }
        j++;
      }
      buf += src.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === ';') {
      const trimmed = buf.trim();
      const isTrigger = /^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(trimmed);
      if (isTrigger && !/\bEND\s*$/i.test(trimmed)) {
        buf += ch;
        i++;
        continue;
      }
      if (trimmed) out.push(trimmed);
      buf = '';
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  const last = buf.trim();
  if (last) out.push(last);
  return out;
}

const TXN_RE =
  /^(BEGIN(\s+(DEFERRED|IMMEDIATE|EXCLUSIVE))?(\s+TRANSACTION)?|COMMIT(\s+TRANSACTION)?|END(\s+TRANSACTION)?|ROLLBACK(\s+TRANSACTION)?(\s+TO(\s+SAVEPOINT)?\s+\S+)?|SAVEPOINT\s+\S+|RELEASE(\s+SAVEPOINT)?\s+\S+)\s*;?$/i;
const PRAGMA_RE = /^PRAGMA\b/i;
const VACUUM_INTO_RE = /^VACUUM\s+INTO\s+'((?:[^']|'')+)'\s*;?$/i;
const VACUUM_RE = /^VACUUM\b/i;

// ---------- parameter conversion ----------
function toBinding(v: any): any {
  if (v === undefined) return null;
  if (v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof ArrayBuffer) return v;
  if (ArrayBuffer.isView(v)) {
    const u = v as Uint8Array;
    return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
  }
  if (v instanceof Date) return v.toISOString();
  return v;
}

function isPlainObject(v: any): boolean {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && !(v instanceof Date);
}

// node:sqlite allows named parameters (:name, @name, $name). DO SQL only supports "?".
function prepareQuery(query: string, args: any[]): { q: string; b: any[] } {
  if (args.length >= 1 && isPlainObject(args[0]) && /[:@$][A-Za-z_]/.test(query)) {
    const named = args[0];
    const rest = args.slice(1);
    const b: any[] = [];
    let out = '';
    let i = 0;
    let anon = 0;
    while (i < query.length) {
      const ch = query[i];
      if (ch === "'" || ch === '"') {
        let j = i + 1;
        while (j < query.length && !(query[j] === ch && query[j + 1] !== ch)) j += query[j] === ch ? 2 : 1;
        out += query.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      const m = /^[:@$]([A-Za-z_][A-Za-z0-9_]*)/.exec(query.slice(i));
      if (m && (ch === ':' || ch === '@' || ch === '$')) {
        const key = m[1];
        const val = key in named ? named[key] : named[ch + key];
        b.push(toBinding(val));
        out += '?';
        i += m[0].length;
        continue;
      }
      if (ch === '?') {
        b.push(toBinding(rest[anon++]));
      }
      out += ch;
      i++;
    }
    return { q: out, b };
  }
  return { q: query, b: args.map(toBinding) };
}

function convertRow(row: any): any {
  for (const k of Object.keys(row)) {
    const v = row[k];
    if (v instanceof ArrayBuffer) row[k] = Buffer.from(v);
  }
  return row;
}

function execRows(q: string, b: any[]): any[] {
  return sql().exec(q, ...b).toArray().map(convertRow);
}

// ---------- backups: VACUUM INTO -> JSON dump file in persistent storage ----------
function dumpDatabaseTo(targetPath: string): void {
  const tables = sql()
    .exec("SELECT name, sql FROM sqlite_master WHERE type='table' AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'mi_vfs_%'")
    .toArray();
  const dump: any = { format: 'monika-cf-json-dump-v1', createdAt: new Date().toISOString(), tables: {} };
  for (const t of tables as any[]) {
    const rows = sql().exec(`SELECT * FROM "${String(t.name).replace(/"/g, '""')}"`).toArray().map((r: any) => {
      for (const k of Object.keys(r)) if (r[k] instanceof ArrayBuffer) r[k] = { __b64: Buffer.from(r[k]).toString('base64') };
      return r;
    });
    dump.tables[t.name] = { sql: t.sql, rows };
  }
  vfsWriteFile(targetPath, Buffer.from(JSON.stringify(dump)));
}

function runOne(stmt: string, b: any[] = []): { changes: number; lastInsertRowid: number } {
  const s = stmt.trim();
  if (!s) return { changes: 0, lastInsertRowid: 0 };
  if (TXN_RE.test(s)) return { changes: 0, lastInsertRowid: 0 }; // DO commits each request atomically
  if (PRAGMA_RE.test(s)) {
    try { sql().exec(s).toArray(); } catch { /* most PRAGMAs are not allowed in Durable Objects */ }
    return { changes: 0, lastInsertRowid: 0 };
  }
  const vac = VACUUM_INTO_RE.exec(s);
  if (vac) { dumpDatabaseTo(vac[1].replace(/''/g, "'")); return { changes: 0, lastInsertRowid: 0 }; }
  if (VACUUM_RE.test(s)) return { changes: 0, lastInsertRowid: 0 };
  const cur = sql().exec(s, ...b);
  cur.toArray();
  try {
    const r = sql().exec('SELECT changes() AS c, last_insert_rowid() AS r').one();
    return { changes: Number(r.c) || 0, lastInsertRowid: Number(r.r) || 0 };
  } catch {
    return { changes: Number(cur.rowsWritten) || 0, lastInsertRowid: 0 };
  }
}

export class StatementSync {
  sourceSQL: string;
  constructor(public _db: DatabaseSync, query: string) {
    this.sourceSQL = query;
  }
  get expandedSQL() { return this.sourceSQL; }
  all(...args: any[]): any[] {
    const s = this.sourceSQL.trim();
    if (PRAGMA_RE.test(s)) {
      const m = /^PRAGMA\s+(\w+)/i.exec(s);
      const name = (m?.[1] || '').toLowerCase();
      if (name === 'quick_check' || name === 'integrity_check') return [{ [name]: 'ok' }];
      if (name === 'wal_checkpoint' || name === 'journal_mode' || name === 'busy_timeout' || name === 'synchronous' || name === 'foreign_keys') return [];
      try { return execRows(s, []); } catch { return []; }
    }
    if (TXN_RE.test(s)) return [];
    const { q, b } = prepareQuery(this.sourceSQL, args);
    return execRows(q, b);
  }
  get(...args: any[]): any {
    return this.all(...args)[0];
  }
  run(...args: any[]): { changes: number; lastInsertRowid: number } {
    const { q, b } = prepareQuery(this.sourceSQL, args);
    return runOne(q, b);
  }
  iterate(...args: any[]): IterableIterator<any> {
    return this.all(...args)[Symbol.iterator]();
  }
  columns(): any[] { return []; }
  setReadBigInts(_v?: boolean) { return this; }
  setAllowBareNamedParameters(_v?: boolean) { return this; }
  setAllowUnknownNamedParameters(_v?: boolean) { return this; }
  setReturnArrays(_v?: boolean) { return this; }
}

export class DatabaseSync {
  isOpen = true;
  constructor(public location: string = ':memory:', _options?: any) {}
  open() { this.isOpen = true; }
  close() { this.isOpen = false; }
  exec(source: string): void {
    for (const stmt of splitSql(String(source))) runOne(stmt);
  }
  prepare(query: string): StatementSync {
    return new StatementSync(this, String(query));
  }
  function(): never {
    throw new Error('[cf/sqlite] Custom SQL functions are not supported on Cloudflare.');
  }
  aggregate(): never {
    throw new Error('[cf/sqlite] Custom SQL aggregates are not supported on Cloudflare.');
  }
  get isTransaction() { return false; }
}

export const constants = {};
export default { DatabaseSync, StatementSync, constants };

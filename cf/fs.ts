// Monika ERP - Cloudflare adapter: replaces `node:fs` inside the Cloudflare build only.
// Files under the app's data folder (uploads, KYC docs, invoices, chat files, backups) are stored
// PERMANENTLY inside the Durable Object SQLite database (synchronous, like the original code).
// Every other path is passed through to Cloudflare's built-in virtual file system.
import * as realFs from 'fs';
import nodePath from 'node:path';
import { Readable, Writable } from 'node:stream';

const g = globalThis as any;
g.__CF_FS_SHIM = true;

const CHUNK = 1024 * 1024; // 1 MB chunks (DO row limit is 2 MB)
const posix = nodePath.posix;
let tablesReady = false;

function sql(): any {
  if (!g.__CF_SQL) throw new Error('[cf/fs] Durable Object SQL storage is not bound yet.');
  const s = g.__CF_SQL;
  if (!tablesReady) {
    s.exec('CREATE TABLE IF NOT EXISTS mi_vfs_files (path TEXT PRIMARY KEY, is_dir INTEGER NOT NULL, size INTEGER NOT NULL DEFAULT 0, mtime INTEGER NOT NULL, chunks INTEGER NOT NULL DEFAULT 0)');
    s.exec('CREATE TABLE IF NOT EXISTS mi_vfs_chunks (path TEXT NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (path, idx))');
    tablesReady = true;
  }
  return s;
}

function toPathString(p: any): string {
  if (p instanceof URL) return decodeURIComponent(p.pathname);
  if (Buffer.isBuffer(p)) return p.toString('utf8');
  return String(p);
}

export function normPath(p: any): string {
  return posix.resolve(toPathString(p).replace(/\\/g, '/'));
}

export function isVfsPath(p: any): boolean {
  const n = normPath(p);
  if (/(^|\/)data(\/|$)/.test(n)) return true;
  return !(n.startsWith('/bundle') || n.startsWith('/tmp') || n.startsWith('/dev'));
}

function fsError(code: string, syscall: string, p: string): any {
  const msgs: Record<string, string> = { ENOENT: 'no such file or directory', EISDIR: 'illegal operation on a directory', ENOTDIR: 'not a directory', ENOTEMPTY: 'directory not empty' };
  const e: any = new Error(`${code}: ${msgs[code] || code}, ${syscall} '${p}'`);
  e.code = code; e.syscall = syscall; e.path = p; e.errno = code === 'ENOENT' ? -2 : -1;
  return e;
}

function getEntry(p: string): any {
  return sql().exec('SELECT path, is_dir, size, mtime, chunks FROM mi_vfs_files WHERE path = ?', p).toArray()[0];
}

function ensureDir(p: string): void {
  if (p === '/' ) return;
  const parts = p.split('/').filter(Boolean);
  let cur = '';
  const now = Date.now();
  for (const part of parts) {
    cur += '/' + part;
    sql().exec('INSERT OR IGNORE INTO mi_vfs_files (path, is_dir, size, mtime, chunks) VALUES (?, 1, 0, ?, 0)', cur, now);
  }
}

function toBuffer(data: any, enc?: any): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  const encoding = typeof enc === 'string' ? enc : enc?.encoding || 'utf8';
  return Buffer.from(String(data), encoding);
}

export function vfsWriteFile(p: any, data: any, opts?: any): void {
  const n = normPath(p);
  const buf = toBuffer(data, opts);
  const s = sql();
  ensureDir(posix.dirname(n));
  s.exec('DELETE FROM mi_vfs_chunks WHERE path = ?', n);
  let chunks = 0;
  for (let off = 0; off < buf.length; off += CHUNK) {
    const part = buf.subarray(off, Math.min(off + CHUNK, buf.length));
    s.exec('INSERT INTO mi_vfs_chunks (path, idx, data) VALUES (?, ?, ?)', n, chunks, part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength));
    chunks++;
  }
  s.exec('INSERT OR REPLACE INTO mi_vfs_files (path, is_dir, size, mtime, chunks) VALUES (?, 0, ?, ?, ?)', n, buf.length, Date.now(), chunks);
}

export function vfsReadFile(p: any): Buffer {
  const n = normPath(p);
  const e = getEntry(n);
  if (!e) throw fsError('ENOENT', 'open', n);
  if (e.is_dir) throw fsError('EISDIR', 'read', n);
  const rows = sql().exec('SELECT data FROM mi_vfs_chunks WHERE path = ? ORDER BY idx ASC', n).toArray();
  return Buffer.concat(rows.map((r: any) => Buffer.from(r.data)));
}

export function vfsUsage(): { files: number; bytes: number } {
  const r = sql().exec('SELECT COUNT(*) AS c, COALESCE(SUM(size),0) AS b FROM mi_vfs_files WHERE is_dir = 0').one();
  return { files: Number(r.c), bytes: Number(r.b) };
}

function makeStats(e: any, p: string): any {
  const d = new Date(Number(e?.mtime || 0));
  const isDir = Boolean(e?.is_dir);
  return {
    dev: 0, ino: 0, mode: isDir ? 0o40755 : 0o100644, nlink: 1, uid: 0, gid: 0, rdev: 0,
    size: Number(e?.size || 0), blksize: 4096, blocks: Math.ceil(Number(e?.size || 0) / 512),
    atimeMs: d.getTime(), mtimeMs: d.getTime(), ctimeMs: d.getTime(), birthtimeMs: d.getTime(),
    atime: d, mtime: d, ctime: d, birthtime: d,
    isFile: () => !isDir, isDirectory: () => isDir, isSymbolicLink: () => false,
    isBlockDevice: () => false, isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false,
    path: p,
  };
}

// ---------------- synchronous API ----------------
export function existsSync(p: any): boolean {
  if (!isVfsPath(p)) return realFs.existsSync(p);
  try { return Boolean(getEntry(normPath(p))); } catch { return false; }
}

export function statSync(p: any, opts?: any): any {
  if (!isVfsPath(p)) return (realFs.statSync as any)(p, opts);
  const n = normPath(p);
  const e = getEntry(n);
  if (!e) {
    if (/\.db$/i.test(n)) {
      // The real database lives in Durable Object storage: report its size.
      return makeStats({ is_dir: 0, size: Number(sql().databaseSize || 0), mtime: Date.now() }, n);
    }
    if (opts?.throwIfNoEntry === false) return undefined;
    throw fsError('ENOENT', 'stat', n);
  }
  return makeStats(e, n);
}
export const lstatSync = statSync;

export function mkdirSync(p: any, _opts?: any): any {
  if (!isVfsPath(p)) return (realFs.mkdirSync as any)(p, _opts);
  ensureDir(normPath(p));
  return undefined;
}

export function writeFileSync(p: any, data: any, opts?: any): void {
  if (typeof p === 'number') return (realFs.writeFileSync as any)(p, data, opts);
  if (!isVfsPath(p)) return (realFs.writeFileSync as any)(p, data, opts);
  if (opts && typeof opts === 'object' && String(opts.flag || '').startsWith('a')) return appendFileSync(p, data, opts);
  vfsWriteFile(p, data, opts);
}

export function appendFileSync(p: any, data: any, opts?: any): void {
  if (!isVfsPath(p)) return (realFs.appendFileSync as any)(p, data, opts);
  const n = normPath(p);
  const prev = getEntry(n) ? vfsReadFile(n) : Buffer.alloc(0);
  vfsWriteFile(n, Buffer.concat([prev, toBuffer(data, opts)]));
}

export function readFileSync(p: any, opts?: any): any {
  if (typeof p === 'number' || !isVfsPath(p)) return (realFs.readFileSync as any)(p, opts);
  const buf = vfsReadFile(p);
  const enc = typeof opts === 'string' ? opts : opts?.encoding;
  return enc ? buf.toString(enc) : buf;
}

export function unlinkSync(p: any): void {
  if (!isVfsPath(p)) return (realFs.unlinkSync as any)(p);
  const n = normPath(p);
  const e = getEntry(n);
  if (!e) throw fsError('ENOENT', 'unlink', n);
  if (e.is_dir) throw fsError('EISDIR', 'unlink', n);
  sql().exec('DELETE FROM mi_vfs_chunks WHERE path = ?', n);
  sql().exec('DELETE FROM mi_vfs_files WHERE path = ?', n);
}

export function rmSync(p: any, opts?: any): void {
  if (!isVfsPath(p)) return (realFs.rmSync as any)(p, opts);
  const n = normPath(p);
  const e = getEntry(n);
  if (!e) { if (opts?.force) return; throw fsError('ENOENT', 'rm', n); }
  if (e.is_dir) {
    const like = n.replace(/[\\%_]/g, '\\$&') + '/%';
    const hasChildren = sql().exec("SELECT 1 FROM mi_vfs_files WHERE path LIKE ? ESCAPE '\\' LIMIT 1", like).toArray().length > 0;
    if (hasChildren && !opts?.recursive) throw fsError('ENOTEMPTY', 'rm', n);
    sql().exec("DELETE FROM mi_vfs_chunks WHERE path LIKE ? ESCAPE '\\'", like);
    sql().exec("DELETE FROM mi_vfs_files WHERE path LIKE ? ESCAPE '\\'", like);
  } else {
    sql().exec('DELETE FROM mi_vfs_chunks WHERE path = ?', n);
  }
  sql().exec('DELETE FROM mi_vfs_files WHERE path = ?', n);
}

export function rmdirSync(p: any, opts?: any): void {
  if (!isVfsPath(p)) return (realFs.rmdirSync as any)(p, opts);
  rmSync(p, { recursive: Boolean(opts?.recursive) });
}

export function renameSync(from: any, to: any): void {
  if (!isVfsPath(from) && !isVfsPath(to)) return (realFs.renameSync as any)(from, to);
  const a = normPath(from);
  const b = normPath(to);
  const e = getEntry(a);
  if (!e) throw fsError('ENOENT', 'rename', a);
  ensureDir(posix.dirname(b));
  if (e.is_dir) {
    const rows = sql().exec("SELECT path FROM mi_vfs_files WHERE path = ? OR path LIKE ? ESCAPE '\\'", a, a.replace(/[\\%_]/g, '\\$&') + '/%').toArray();
    for (const r of rows as any[]) {
      const np = b + String(r.path).slice(a.length);
      sql().exec('UPDATE mi_vfs_files SET path = ? WHERE path = ?', np, r.path);
      sql().exec('UPDATE mi_vfs_chunks SET path = ? WHERE path = ?', np, r.path);
    }
    return;
  }
  if (getEntry(b)) { sql().exec('DELETE FROM mi_vfs_chunks WHERE path = ?', b); sql().exec('DELETE FROM mi_vfs_files WHERE path = ?', b); }
  sql().exec('UPDATE mi_vfs_files SET path = ?, mtime = ? WHERE path = ?', b, Date.now(), a);
  sql().exec('UPDATE mi_vfs_chunks SET path = ? WHERE path = ?', b, a);
}

export function copyFileSync(from: any, to: any): void {
  if (!isVfsPath(from) && !isVfsPath(to)) return (realFs.copyFileSync as any)(from, to);
  const data = isVfsPath(from) ? vfsReadFile(from) : (realFs.readFileSync as any)(from);
  writeFileSync(to, data);
}

export function readdirSync(p: any, opts?: any): any[] {
  if (!isVfsPath(p)) return (realFs.readdirSync as any)(p, opts);
  const n = normPath(p);
  const e = getEntry(n);
  if (!e) throw fsError('ENOENT', 'scandir', n);
  if (!e.is_dir) throw fsError('ENOTDIR', 'scandir', n);
  const prefix = n === '/' ? '/' : n + '/';
  const rows = sql().exec("SELECT path, is_dir FROM mi_vfs_files WHERE path LIKE ? ESCAPE '\\'", prefix.replace(/[\\%_]/g, '\\$&') + '%').toArray();
  const direct = (rows as any[]).filter((r) => !String(r.path).slice(prefix.length).includes('/'));
  if (opts?.withFileTypes) {
    return direct.map((r) => {
      const name = String(r.path).slice(prefix.length);
      const isDir = Boolean(r.is_dir);
      return { name, parentPath: n, path: n, isFile: () => !isDir, isDirectory: () => isDir, isSymbolicLink: () => false };
    });
  }
  return direct.map((r) => String(r.path).slice(prefix.length));
}

export function accessSync(p: any, mode?: any): void {
  if (!isVfsPath(p)) return (realFs.accessSync as any)(p, mode);
  if (!existsSync(p)) throw fsError('ENOENT', 'access', normPath(p));
}

export function realpathSync(p: any): string {
  return isVfsPath(p) ? normPath(p) : (realFs.realpathSync as any)(p);
}

export function createReadStream(p: any, opts?: any): any {
  if (!isVfsPath(p)) return (realFs.createReadStream as any)(p, opts);
  const buf = vfsReadFile(p);
  const start = Number(opts?.start ?? 0);
  const end = opts?.end !== undefined ? Number(opts.end) + 1 : buf.length;
  return Readable.from([buf.subarray(start, end)]);
}

export function createWriteStream(p: any, opts?: any): any {
  if (!isVfsPath(p)) return (realFs.createWriteStream as any)(p, opts);
  const parts: Buffer[] = [];
  return new Writable({
    write(chunk, enc, cb) { parts.push(toBuffer(chunk, enc)); cb(); },
    final(cb) { try { vfsWriteFile(p, Buffer.concat(parts)); cb(); } catch (err: any) { cb(err); } },
  });
}

// ---------------- callback API ----------------
function cbWrap(fn: (...a: any[]) => any) {
  return (...args: any[]) => {
    const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
    let result: any; let error: any = null;
    try { result = fn(...args); } catch (e) { error = e; }
    if (cb) queueMicrotask(() => cb(error, result));
  };
}
export const readFile = cbWrap(readFileSync);
export const writeFile = cbWrap(writeFileSync);
export const appendFile = cbWrap(appendFileSync);
export const unlink = cbWrap(unlinkSync);
export const stat = cbWrap(statSync);
export const lstat = cbWrap(statSync);
export const mkdir = cbWrap(mkdirSync);
export const readdir = cbWrap(readdirSync);
export const rename = cbWrap(renameSync);
export const copyFile = cbWrap(copyFileSync);
export const rm = cbWrap(rmSync);
export const access = cbWrap(accessSync);
export function exists(p: any, cb: (v: boolean) => void) { queueMicrotask(() => cb(existsSync(p))); }

// ---------------- promise API ----------------
const pWrap = (fn: (...a: any[]) => any) => async (...a: any[]) => fn(...a);
export const promises = {
  readFile: pWrap(readFileSync), writeFile: pWrap(writeFileSync), appendFile: pWrap(appendFileSync),
  unlink: pWrap(unlinkSync), stat: pWrap(statSync), lstat: pWrap(statSync), mkdir: pWrap(mkdirSync),
  readdir: pWrap(readdirSync), rename: pWrap(renameSync), copyFile: pWrap(copyFileSync), rm: pWrap(rmSync),
  access: pWrap(accessSync), realpath: pWrap(realpathSync),
};

export const constants = (realFs as any).constants || { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1 };

const api: any = {
  ...(realFs as any),
  existsSync, statSync, lstatSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, unlinkSync, rmSync,
  rmdirSync, renameSync, copyFileSync, readdirSync, accessSync, realpathSync, createReadStream, createWriteStream,
  readFile, writeFile, appendFile, unlink, stat, lstat, mkdir, readdir, rename, copyFile, rm, access, exists,
  promises, constants,
};
export default api;

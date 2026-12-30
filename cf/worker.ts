// Monika ERP - Cloudflare entry point.
// - Static frontend (dist/) is served by Cloudflare Static Assets.
// - /api/*, /ws/* and /__cf/* go to ONE Durable Object ("main") that runs the existing Express server
//   with its SQLite database stored inside the Durable Object.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import http from 'node:http';
import nodePath from 'node:path';
import express from 'express';
import { isVfsPath, normPath, vfsReadFile, vfsUsage } from './fs.ts';

const PORT = Number(process.env.PORT || 3000);
const g = globalThis as any;

// ---------- capture startup + websocket upgrade listeners from the existing server code ----------
let resolveListening: () => void = () => {};
const listening = new Promise<void>((r) => (resolveListening = r));
const upgradeListeners: Array<(req: any, socket: any, head: any) => void> = [];
const recentErrors: string[] = [];
let bootError: string | null = null;

const serverProto: any = (http as any).Server.prototype;
const origOn = serverProto.on;
serverProto.on = function (event: string, fn: any) {
  if (event === 'upgrade') upgradeListeners.push(fn);
  return origOn.call(this, event, fn);
};
serverProto.addListener = serverProto.on;
const origListen = serverProto.listen;
serverProto.listen = function (...args: any[]) {
  const r = origListen.apply(this, args);
  resolveListening();
  return r;
};

const origConsoleError = console.error.bind(console);
console.error = (...args: any[]) => {
  try {
    const line = args.map((a) => (a instanceof Error ? `${a.message}\n${(a.stack || '').split('\n').slice(0, 4).join('\n')}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    recentErrors.unshift(`${new Date().toISOString()} ${line}`.slice(0, 1500));
    if (recentErrors.length > 25) recentErrors.pop();
  } catch { /* ignore */ }
  origConsoleError(...args);
};

(process as any).exit = (code?: number) => {
  if (!bootError) bootError = `process.exit(${code ?? 0}) was called. Check /__cf/diag "recentErrors".`;
};

// ---------- make res.sendFile / res.download work for files stored in the Durable Object ----------
const resProto: any = (express as any).response;
const origSendFile = resProto.sendFile;
const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.db': 'application/octet-stream',
};
resProto.sendFile = function (p: any, opts?: any, cb?: any) {
  if (typeof opts === 'function') { cb = opts; opts = undefined; }
  const full = opts?.root ? nodePath.join(String(opts.root), String(p)) : String(p);
  if (!isVfsPath(full)) return origSendFile.call(this, p, opts, cb);
  try {
    const buf = vfsReadFile(full);
    const ext = nodePath.extname(normPath(full)).toLowerCase();
    if (!this.get('Content-Type')) this.set('Content-Type', MIME[ext] || 'application/octet-stream');
    if (opts?.headers) this.set(opts.headers);
    this.send(buf);
    if (cb) cb();
  } catch (err: any) {
    if (cb) cb(err);
    else this.status(err?.code === 'ENOENT' ? 404 : 500).json({ error: 'File not found.' });
  }
};
resProto.download = function (p: any, filename?: any, opts?: any, cb?: any) {
  if (typeof filename === 'function') { cb = filename; filename = undefined; }
  else if (typeof filename === 'object' && filename) { cb = opts; opts = filename; filename = undefined; }
  if (typeof opts === 'function') { cb = opts; opts = undefined; }
  const name = String(filename || nodePath.basename(String(p))).replace(/"/g, '');
  this.set('Content-Disposition', `attachment; filename="${name}"`);
  return this.sendFile(p, opts, cb);
};

// ---------- the Durable Object that runs the ERP ----------
export class ErpDO extends DurableObject {
  private ready: Promise<void>;
  private handler: any;

  constructor(ctx: any, env: any) {
    super(ctx, env);
    g.__CF_SQL = ctx.storage.sql;
    g.__CF_STORAGE = ctx.storage;
    g.__CF_ENV = env;
    this.handler = httpServerHandler({ port: PORT });
    this.ready = ctx.blockConcurrencyWhile(async () => {
      try {
        await import('../server.ts');
        const timeout = new Promise<string>((r) => setTimeout(() => r('timeout'), 20000));
        const result = await Promise.race([listening.then(() => 'ok'), timeout]);
        if (result !== 'ok' && !bootError) bootError = 'Server did not start within 20 seconds. Check /__cf/diag "recentErrors".';
      } catch (err: any) {
        bootError = `Startup failed: ${err?.message || err}\n${String(err?.stack || '').split('\n').slice(0, 6).join('\n')}`;
        console.error('[cf] startup failed', err);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    await this.ready;
    const url = new URL(request.url);
    if (url.pathname === '/__cf/diag') return this.diag(url);
    if (bootError) {
      return Response.json({ error: 'ERP server failed to start on Cloudflare.', detail: bootError, recentErrors: recentErrors.slice(0, 5) }, { status: 500 });
    }
    if ((request.headers.get('Upgrade') || '').toLowerCase() === 'websocket') return this.upgrade(request, url);
    return this.handler.fetch(request, (this as any).env, (this as any).ctx);
  }

  private upgrade(request: Request, url: URL): Response {
    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const ip = request.headers.get('cf-connecting-ip') || '0.0.0.0';
    const fakeReq: any = { url: url.pathname + url.search, method: 'GET', headers, httpVersion: '1.1', socket: { remoteAddress: ip }, connection: { remoteAddress: ip } };
    const fakeSocket: any = {
      __cfResponse: null as Response | null,
      _status: 0,
      write(s: any) { const m = /HTTP\/1\.1\s+(\d{3})/.exec(String(s)); if (m) this._status = Number(m[1]); return true; },
      destroy() { /* no-op */ }, end() { /* no-op */ }, on() { return this; }, once() { return this; }, removeListener() { return this; }, setTimeout() { return this; },
    };
    for (const listener of upgradeListeners) {
      try { listener(fakeReq, fakeSocket, Buffer.alloc(0)); } catch (err) { console.error('[cf] upgrade listener error', err); }
      if (fakeSocket.__cfResponse || fakeSocket._status) break;
    }
    if (fakeSocket.__cfResponse) return fakeSocket.__cfResponse;
    return new Response('WebSocket connection refused', { status: fakeSocket._status || 404 });
  }

  private diag(url: URL): Response {
    const env: any = (this as any).env;
    if (!env.DIAG_KEY || url.searchParams.get('key') !== env.DIAG_KEY) return new Response('Forbidden', { status: 403 });
    const s: any = (this as any).ctx.storage.sql;
    let largestKv: any = null;
    try { largestKv = s.exec('SELECT key, length(value) AS bytes FROM kv_state ORDER BY length(value) DESC LIMIT 5').toArray(); } catch { largestKv = 'kv_state not found'; }
    let files: any = null;
    try { files = vfsUsage(); } catch (e: any) { files = String(e?.message || e); }
    return Response.json({
      ok: !bootError,
      bootError,
      shims: { sqlite: Boolean(g.__CF_SQLITE_SHIM), fs: Boolean(g.__CF_FS_SHIM), ws: Boolean(g.__CF_WS_SHIM), mail: Boolean(g.__CF_MAIL_SHIM) },
      upgradeListeners: upgradeListeners.length,
      databaseMB: Number(((s.databaseSize || 0) / 1048576).toFixed(3)),
      storedFiles: files,
      largestDataGroups: largestKv,
      emailConfigured: Boolean(env.EMAIL_SCRIPT_URL && env.EMAIL_SCRIPT_SECRET),
      recentErrors,
      time: new Date().toISOString(),
    });
  }
}

// ---------- front door ----------
export default {
  async fetch(request: Request, env: any): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p.startsWith('/api/') || p === '/api' || p.startsWith('/ws/') || p.startsWith('/__cf/')) {
      const stub = env.ERP.get(env.ERP.idFromName('main'));
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

// Monika ERP - Cloudflare adapter: replaces the `ws` package inside the Cloudflare build only.
// Wraps Cloudflare WebSocketPair so existing team-chat code (ws.on/send/close/readyState) keeps working.
import { EventEmitter } from 'node:events';

const g = globalThis as any;
g.__CF_WS_SHIM = true;

export class WebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  CONNECTING = 0;
  OPEN = 1;
  CLOSING = 2;
  CLOSED = 3;
  readyState = 1;
  private _s: any;
  constructor(cfSocket: any) {
    super();
    this._s = cfSocket;
    cfSocket.addEventListener('message', (e: any) => {
      const isBinary = typeof e.data !== 'string';
      const data = isBinary ? Buffer.from(e.data) : Buffer.from(String(e.data), 'utf8');
      this.emit('message', data, isBinary);
    });
    cfSocket.addEventListener('close', (e: any) => this._markClosed(e?.code ?? 1005, e?.reason ?? ''));
    cfSocket.addEventListener('error', (e: any) => {
      this.emit('error', e instanceof Error ? e : new Error('WebSocket error'));
      this._markClosed(1006, 'error');
    });
  }
  private _markClosed(code: number, reason: string) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close', code, Buffer.from(String(reason || '')));
  }
  send(data: any, opts?: any, cb?: any) {
    if (typeof opts === 'function') { cb = opts; }
    try {
      if (this.readyState !== 1) throw new Error('WebSocket is not open');
      this._s.send(typeof data === 'string' ? data : ArrayBuffer.isView(data) ? data : String(data));
      if (cb) cb();
    } catch (err) {
      if (cb) cb(err); else this.emit('error', err);
    }
  }
  close(code?: number, reason?: string) {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    try { this._s.close(code || 1000, String(reason || '')); } catch { /* ignore */ }
    this._markClosed(code || 1000, String(reason || ''));
  }
  terminate() { this.close(1000, 'terminated'); }
  ping() { /* Cloudflare handles protocol pings automatically */ }
  pong() { /* no-op */ }
}

export class WebSocketServer extends EventEmitter {
  options: any;
  clients = new Set<WebSocket>();
  constructor(options?: any, cb?: any) {
    super();
    this.options = options || {};
    if (typeof cb === 'function') queueMicrotask(cb);
  }
  // Called by app code from inside http 'upgrade' listeners. `socket` is the adapter's fake socket.
  handleUpgrade(req: any, socket: any, _head: any, cb: (ws: WebSocket, req: any) => void) {
    const Pair = (globalThis as any).WebSocketPair;
    const pair = new Pair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    const ws = new WebSocket(server);
    if (this.options.clientTracking !== false) {
      this.clients.add(ws);
      ws.on('close', () => this.clients.delete(ws));
    }
    socket.__cfResponse = new Response(null, { status: 101, webSocket: client } as any);
    cb(ws, req);
  }
  shouldHandle() { return true; }
  close(cb?: any) {
    for (const c of this.clients) c.close(1001, 'server closing');
    if (typeof cb === 'function') queueMicrotask(cb);
  }
  address() { return null; }
}

export const Server = WebSocketServer;
export function createWebSocketStream(): never {
  throw new Error('[cf/ws] createWebSocketStream is not supported on Cloudflare.');
}
export default Object.assign(WebSocket, { WebSocket, WebSocketServer, Server, createWebSocketStream });

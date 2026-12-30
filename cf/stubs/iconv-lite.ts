// Cloudflare Workers replacement for "iconv-lite".
// The real package crashes at Worker startup (require_streams is not a function).
// Express/body-parser/raw-body only need basic decode/encode, which Buffer covers.
import { Buffer } from 'node:buffer';

const ALIASES: Record<string, string> = {
  'utf8': 'utf8', 'utf-8': 'utf8', 'unicode-1-1-utf-8': 'utf8',
  'utf16le': 'utf16le', 'utf-16le': 'utf16le', 'ucs2': 'utf16le', 'ucs-2': 'utf16le', 'utf16': 'utf16le', 'utf-16': 'utf16le',
  'latin1': 'latin1', 'binary': 'latin1', 'iso-8859-1': 'latin1', 'iso8859-1': 'latin1', 'l1': 'latin1',
  'ascii': 'ascii', 'us-ascii': 'ascii',
  'base64': 'base64', 'hex': 'hex',
};

function norm(enc: unknown): string | null {
  const key = String(enc ?? 'utf8').toLowerCase().trim();
  return ALIASES[key] ?? null;
}

function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

export function encodingExists(enc: unknown): boolean {
  return norm(enc) !== null;
}

export function decode(buf: any, enc?: unknown, opts?: { stripBOM?: boolean }): string {
  const e = norm(enc);
  if (!e) throw new Error(`Encoding not recognized: '${String(enc)}'`);
  const s = Buffer.isBuffer(buf) ? buf.toString(e as BufferEncoding) : Buffer.from(buf ?? '').toString(e as BufferEncoding);
  return opts?.stripBOM === false ? s : stripBom(s);
}

export function encode(str: any, enc?: unknown): Buffer {
  const e = norm(enc);
  if (!e) throw new Error(`Encoding not recognized: '${String(enc)}'`);
  return Buffer.from(String(str ?? ''), e as BufferEncoding);
}

export function getDecoder(enc?: unknown, opts?: { stripBOM?: boolean }) {
  const e = norm(enc);
  if (!e) throw new Error(`Encoding not recognized: '${String(enc)}'`);
  const chunks: Buffer[] = [];
  let first = true;
  return {
    write(chunk: any): string {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return '';
    },
    end(): string {
      if (!chunks.length) return '';
      let s = Buffer.concat(chunks).toString(e as BufferEncoding);
      chunks.length = 0;
      if (first && opts?.stripBOM !== false) s = stripBom(s);
      first = false;
      return s;
    },
  };
}

export function getEncoder(enc?: unknown) {
  const e = norm(enc);
  if (!e) throw new Error(`Encoding not recognized: '${String(enc)}'`);
  return {
    write: (s: string) => Buffer.from(String(s), e as BufferEncoding),
    end: () => undefined,
  };
}

export const encodings = null;
export function getCodec(enc: unknown) {
  if (!encodingExists(enc)) throw new Error(`Encoding not recognized: '${String(enc)}'`);
  return { encodingName: norm(enc) };
}

const iconv = { encodingExists, decode, encode, getDecoder, getEncoder, getCodec, encodings };
export default iconv;

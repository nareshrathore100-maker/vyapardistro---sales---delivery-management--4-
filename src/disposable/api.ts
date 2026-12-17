import { useEffect, useState } from 'react';

// Strictly isolated in-memory auth token — NEVER stored in localStorage/sessionStorage
// and NEVER shared with the existing Monika Industries FMCG ERP.
let inMemoryDisposableToken: string | null = null;

export function setDisposableToken(token: string | null): void {
  inMemoryDisposableToken = token;
}

export function getDisposableToken(): string | null {
  return inMemoryDisposableToken;
}

export async function disposableFetch<T = unknown>(
  endpoint: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryDisposableToken) {
    headers.Authorization = `Bearer ${inMemoryDisposableToken}`;
  }

  const res = await fetch(`/api/disposable${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function useProtectedMediaUrl(filename: string | null | undefined): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!filename || !inMemoryDisposableToken) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;

    fetch(`/api/disposable/media/${encodeURIComponent(filename)}`, {
      headers: {
        Authorization: `Bearer ${inMemoryDisposableToken}`,
      },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setBlobUrl(null);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [filename]);

  return blobUrl;
}

export function downloadExcelCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens Unicode & tabular columns cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatNumber(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString('en-IN');
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

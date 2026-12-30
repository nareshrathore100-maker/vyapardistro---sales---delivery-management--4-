// Monika ERP - Cloudflare adapter: replaces `nodemailer` inside the Cloudflare build only.
// Cloudflare Workers cannot open SMTP connections, so mail is sent through your Google Apps Script
// (Gmail MailApp). Uses Worker secrets EMAIL_SCRIPT_URL and EMAIL_SCRIPT_SECRET.
const g = globalThis as any;
g.__CF_MAIL_SHIM = true;

function firstAddress(to: any): string {
  if (Array.isArray(to)) return firstAddress(to[0]);
  if (to && typeof to === 'object') return String(to.address || '');
  const s = String(to || '');
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1] : s).trim();
}

export function createTransport(_options?: any) {
  return {
    async sendMail(msg: any) {
      const url = String(process.env.EMAIL_SCRIPT_URL || '').trim();
      const secret = String(process.env.EMAIL_SCRIPT_SECRET || '').trim();
      if (!url || !secret) throw new Error('Email service is not configured (EMAIL_SCRIPT_URL / EMAIL_SCRIPT_SECRET).');
      const to = firstAddress(msg?.to);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret,
          to,
          subject: String(msg?.subject || ''),
          text: String(msg?.text || ''),
          html: msg?.html ? String(msg.html) : '',
          fromName: 'Monika Industries',
        }),
        redirect: 'follow',
      });
      const raw = await res.text();
      let data: any;
      try { data = JSON.parse(raw); } catch { throw new Error(`Email service returned an unexpected response (HTTP ${res.status}).`); }
      if (!data?.ok) throw new Error(String(data?.error || 'Email send failed'));
      return { messageId: `apps-script-${Date.now()}`, accepted: [to], rejected: [], response: 'OK', remainingQuota: data.remainingQuota };
    },
    async verify() { return true; },
    close() { /* no-op */ },
  };
}

export default { createTransport };

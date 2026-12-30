/**
 * Monika Industries - Email sender for the Cloudflare ERP (Gmail MailApp).
 * Setup: Project Settings (gear) > Script Properties > add  EMAIL_SECRET = <same value as Cloudflare EMAIL_SCRIPT_SECRET>
 * Deploy: Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy  (URL stays the same)
 */
function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('EMAIL_SECRET');
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!secret || data.secret !== secret) return reply({ ok: false, error: 'Unauthorized' });

    var to = String(data.to || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return reply({ ok: false, error: 'Invalid recipient email' });

    // Abuse protection: max 5 emails per recipient every 10 minutes
    var cache = CacheService.getScriptCache();
    var key = 'rl_' + to.toLowerCase();
    var count = Number(cache.get(key) || 0);
    if (count >= 5) return reply({ ok: false, error: 'Too many emails to this address. Please try again in 10 minutes.' });
    cache.put(key, String(count + 1), 600);

    if (MailApp.getRemainingDailyQuota() < 1) return reply({ ok: false, error: 'Daily Gmail sending limit reached. Try again tomorrow.' });

    var options = { name: String(data.fromName || 'Monika Industries') };
    if (data.html) options.htmlBody = String(data.html);
    MailApp.sendEmail(to, String(data.subject || 'Monika Industries').slice(0, 250), String(data.text || ' '), options);

    return reply({ ok: true, remainingQuota: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

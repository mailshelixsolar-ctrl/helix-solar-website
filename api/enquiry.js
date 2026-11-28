// Vercel serverless function  ->  POST /api/enquiry
// Sends each website enquiry to your business inbox using Resend (https://resend.com).
// Secrets are read ONLY from environment variables. Nothing secret is ever sent to the browser.
//
// Environment variables:
//   RESEND_API_KEY      (required) your Resend API key
//   ENQUIRY_TO_EMAIL    (optional) receiving inbox. Default: mails.helix.solar@gmail.com
//   ENQUIRY_FROM_EMAIL  (optional) sender. Default: "Helix Solar Website <onboarding@resend.dev>"
//   ALLOWED_ORIGINS     (optional) comma-separated website origins allowed to call this API
//                       from a different domain, e.g. https://www.helixsolar.com,https://helixsolar.github.io

const TYPES = ['Residential', 'Commercial', 'Industrial'];
const SERVICES = ['Residential Solar', 'Commercial Solar', 'Industrial Solar', 'Solar AMC & Maintenance'];
const MOBILE_RE = /^(?:\+?91)?[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

// Basic in-memory rate limit: 5 enquiries per IP per 10 minutes (per server instance).
const WINDOW_MS = 10 * 60 * 1000, MAX_HITS = 5, hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return recent.length > MAX_HITS;
}

const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const block = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, '').trim().slice(0, max) : '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setCors(req, res) {
  const origin = req.headers.origin;
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  let sameHost = false;
  try { sameHost = !!origin && new URL(origin).host === req.headers.host; } catch (_) {}
  const ok = !origin || sameHost || allowed.includes(origin);
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return ok;
}

function validate(b) {
  const d = {
    name: line(b.name, 100), mobile: line(b.mobile, 20).replace(/[\s-]/g, ''), email: line(b.email, 150),
    city: line(b.city, 80), type: line(b.type, 30), bill: line(b.bill, 15), capacity: line(b.capacity, 10),
    service: line(b.service, 40), message: block(b.message, 2000),
  };
  const errors = {};
  if (d.name.length < 2) errors.name = 'Please enter your full name.';
  if (!MOBILE_RE.test(d.mobile)) errors.mobile = 'Enter a valid 10-digit mobile number.';
  if (d.email && !EMAIL_RE.test(d.email)) errors.email = 'Enter a valid email address.';
  if (d.city.length < 2) errors.city = 'Please enter your city.';
  if (d.type && !TYPES.includes(d.type)) errors.type = 'Please choose a valid customer type.';
  if (d.service && !SERVICES.includes(d.service)) errors.service = 'Please choose a valid service.';
  if (d.bill && !/^\d{1,9}(\.\d{1,2})?$/.test(d.bill)) errors.bill = 'Enter a valid amount.';
  if (d.capacity && !/^\d{1,5}(\.\d{1,2})?$/.test(d.capacity)) errors.capacity = 'Enter a valid capacity in kW.';
  return { d, errors };
}

function buildEmail(d, when) {
  const rows = [
    ['Customer Name', d.name], ['Mobile Number', d.mobile], ['Email', d.email || 'Not provided'], ['City', d.city],
    ['Customer Type', d.type || 'Not specified'], ['Monthly Electricity Bill', d.bill ? 'Rs. ' + d.bill : 'Not provided'],
    ['Required Solar Capacity', d.capacity ? d.capacity + ' kW' : 'Not provided'],
    ['Service Interested In', d.service || 'Not specified'], ['Message', d.message || 'No message'],
  ];
  const text = ['NEW CUSTOMER ENQUIRY', '', ...rows.map(([k, v]) => `${k}: ${v}`), '', 'Source: Helix Solar Website', `Submitted: ${when} (IST)`].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;background:#F5F8F5;padding:24px">
<table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #dfe8e0">
<tr><td style="background:#123B2A;color:#fff;padding:22px 26px"><div style="font-size:12px;letter-spacing:2px;color:#A3E635">HELIX SOLAR SOLUTIONS</div><div style="font-size:22px;font-weight:bold;margin-top:6px">New Customer Enquiry</div></td></tr>
<tr><td style="padding:10px 26px 4px"><table role="presentation" width="100%" style="border-collapse:collapse">
${rows.map(([k, v]) => `<tr><td style="padding:11px 0;border-bottom:1px solid #eef3ee;color:#5b6b61;font-size:13px;width:38%;vertical-align:top">${esc(k)}</td><td style="padding:11px 0;border-bottom:1px solid #eef3ee;color:#17251D;font-size:15px;font-weight:bold;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
</table></td></tr>
<tr><td style="padding:16px 26px 24px;color:#5b6b61;font-size:12px">Source: Helix Solar Website<br>Submitted: ${esc(when)} (IST)</td></tr></table></div>`;
  return { text, html };
}

module.exports = async function handler(req, res) {
  const originOk = setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  // Health check: open https://YOUR-SITE/api/enquiry in a browser to confirm the backend is deployed and configured (no secrets are shown).
  if (req.method === 'GET') return res.status(200).json({
    ok: true, service: 'helix-enquiry-api', emailKeyConfigured: !!process.env.RESEND_API_KEY,
    recipient: process.env.ENQUIRY_TO_EMAIL || 'mails.helix.solar@gmail.com',
    sender: process.env.ENQUIRY_FROM_EMAIL || 'Helix Solar Website <onboarding@resend.dev>',
  });
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  if (!originOk) return res.status(403).json({ ok: false, error: 'Origin not allowed.' });

  let body = req.body;
  try { if (typeof body === 'string') body = JSON.parse(body); } catch (_) { body = null; }
  if (!body || typeof body !== 'object' || JSON.stringify(body).length > 10000)
    return res.status(400).json({ ok: false, error: 'Invalid request.' });

  // Honeypot: real visitors never fill this hidden field. Pretend success, send nothing.
  if (typeof body.website === 'string' && body.website.trim() !== '') return res.status(200).json({ ok: true });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ ok: false, error: 'Too many enquiries from your connection. Please try again in a few minutes or call us.' });

  const { d, errors } = validate(body);
  if (Object.keys(errors).length) return res.status(400).json({ ok: false, errors, error: 'Please check the highlighted fields.' });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is not set');
    return res.status(500).json({ ok: false, error: 'The enquiry service is not configured yet. Please call or WhatsApp us.' });
  }

  const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const { text, html } = buildEmail(d, when);
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  if (typeof body.submissionId === 'string' && ID_RE.test(body.submissionId)) headers['Idempotency-Key'] = 'helix-enquiry-' + body.submissionId; // retries never send duplicates

  const payload = {
    from: process.env.ENQUIRY_FROM_EMAIL || 'Helix Solar Website <onboarding@resend.dev>',
    to: [process.env.ENQUIRY_TO_EMAIL || 'mails.helix.solar@gmail.com'],
    subject: 'New Solar Enquiry - HELIX SOLAR SOLUTIONS',
    text, html,
  };
  if (d.email) payload.reply_to = d.email;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers, body: JSON.stringify(payload), signal: ctrl.signal });
    clearTimeout(timer);
    if (r.ok) return res.status(200).json({ ok: true }); // only reported after Resend accepts the email
    console.error('Resend rejected the email, status', r.status, (await r.text()).slice(0, 300));
    return res.status(502).json({ ok: false, error: 'We could not send your enquiry right now. Please try again, or contact us on WhatsApp.' });
  } catch (err) {
    console.error('Resend request failed:', err && err.name);
    return res.status(502).json({ ok: false, error: 'We could not send your enquiry right now. Please try again, or contact us on WhatsApp.' });
  }
};

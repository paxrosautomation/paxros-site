// GET /api/health → { status: "ok" | "warn" | "fail", checks: [...] }
// Safe to call publicly: it reports pass/fail and plain messages, never secrets.
// The health-check Worker calls it with ?notify=fail|warn and the X-Health-Key header;
// then, if the status is at or above that level, this endpoint emails the owner itself.
import { getType, MEETING_TYPES } from '../_lib/config.js';
import { getBusy, listBookingStarts, sendMail, missingSettings } from '../_lib/graph.js';
import { computeSlots, windowFor } from '../_lib/slots.js';
import { json, log, escapeHtml } from '../_lib/http.js';

const RANK = { ok: 0, warn: 1, fail: 2 };

async function runChecks(env) {
  const checks = [];
  const add = (name, status, message) => checks.push({ name, status, message });

  const missing = missingSettings(env);
  if (missing.length) {
    add('settings', 'fail', `Missing Cloudflare settings: ${missing.join(', ')}`);
    return checks;
  }
  add('settings', 'ok', 'All settings present');

  if (env.SECRET_EXPIRES) {
    const days = Math.floor((new Date(env.SECRET_EXPIRES + 'T00:00:00Z') - Date.now()) / 86400000);
    if (Number.isNaN(days)) add('secret_expiry', 'warn', 'SECRET_EXPIRES is not a YYYY-MM-DD date');
    else if (days < 0) add('secret_expiry', 'fail', `Client secret expired ${-days} days ago`);
    else if (days <= 30) add('secret_expiry', 'warn', `Client secret expires in ${days} days (${env.SECRET_EXPIRES}). Renew it in Entra and update MS_CLIENT_SECRET and SECRET_EXPIRES.`);
    else add('secret_expiry', 'ok', `Client secret expires in ${days} days`);
  } else {
    add('secret_expiry', 'warn', 'SECRET_EXPIRES not set, so expiry cannot be tracked');
  }

  try {
    const now = new Date();
    const type = getType('strategy') || getType(Object.keys(MEETING_TYPES)[0]);
    const { start, end } = windowFor(type, now);
    const [busy, starts] = await Promise.all([getBusy(env, start, end), listBookingStarts(env, start, end)]);
    add('calendar', 'ok', `Calendar readable (${busy.length} busy blocks in the next ${type.maxDaysAhead} days)`);
    const slots = computeSlots(type, now, busy, starts);
    if (slots.length === 0) add('open_times', 'warn', `No open times for "${type.key}" in the next ${type.maxDaysAhead} days`);
    else if (slots.length < 5) add('open_times', 'warn', `Only ${slots.length} open times for "${type.key}" in the next ${type.maxDaysAhead} days`);
    else add('open_times', 'ok', `${slots.length} open times for "${type.key}"`);
  } catch (err) {
    add('calendar', 'fail', err.message);
  }
  return checks;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const checks = await runChecks(env);
  const status = checks.reduce((s, c) => (RANK[c.status] > RANK[s] ? c.status : s), 'ok');
  let emailed = false;

  const notify = url.searchParams.get('notify');
  const authorized = env.HEALTH_KEY && request.headers.get('X-Health-Key') === env.HEALTH_KEY;
  if (notify && authorized && RANK[status] >= (RANK[notify] ?? 2) && status !== 'ok') {
    try {
      await sendMail(env, {
        to: env.CALENDAR_USER,
        subject: `[Paxros booking] ${status.toUpperCase()}: booking page needs attention`,
        html: `<p>The booking page health check reported <strong>${status}</strong>.</p><ul>${checks
          .filter((c) => c.status !== 'ok')
          .map((c) => `<li><strong>${escapeHtml(c.name)}</strong>: ${escapeHtml(c.message)}</li>`)
          .join('')}</ul><p>Details: https://paxros.com/api/health</p>`,
      });
      emailed = true;
    } catch (err) {
      log('health_email_failed', { message: err.message });
    }
  }
  log('health', { status, emailed });
  return json({ status, checkedAt: new Date().toISOString(), checks, emailed }, status === 'fail' ? 503 : 200);
}

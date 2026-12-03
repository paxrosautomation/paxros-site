// Runs on a schedule (see wrangler.toml) and checks paxros.com/api/health.
// - Every run: a "fail" status emails nathan.victor@paxros.com (sent by the booking site itself).
// - Once a day (the 15:00 UTC run): a "warn" status (e.g. secret expiring soon) emails too.
// - If the site can't send email (for example Microsoft sign-in itself is broken) and
//   ALERT_WEBHOOK_URL is set, it posts the alert there instead (e.g. an ntfy.sh topic for phone push).

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(check(env, new Date(controller.scheduledTime)));
  },
  // Visiting the Worker's URL runs a check now (handy for testing). Needs ?key=HEALTH_KEY.
  async fetch(request, env) {
    const key = new URL(request.url).searchParams.get('key');
    if (!env.HEALTH_KEY || key !== env.HEALTH_KEY) return new Response('Not found', { status: 404 });
    const result = await check(env, new Date());
    return new Response(JSON.stringify(result, null, 2), { headers: { 'Content-Type': 'application/json' } });
  },
};

async function check(env, when) {
  const base = env.SITE_URL || 'https://paxros.com';
  const notify = when.getUTCHours() === 15 ? 'warn' : 'fail';
  let result;
  try {
    const res = await fetch(`${base}/api/health?notify=${notify}`, {
      headers: { 'X-Health-Key': env.HEALTH_KEY || '' },
      signal: AbortSignal.timeout(20000),
    });
    result = await res.json().catch(() => ({ status: 'fail', checks: [{ name: 'site', status: 'fail', message: `Health endpoint returned ${res.status} without JSON` }] }));
  } catch (err) {
    result = { status: 'fail', checks: [{ name: 'site', status: 'fail', message: `Could not reach ${base}: ${err.message}` }] };
  }
  console.log(JSON.stringify({ at: when.toISOString(), status: result.status, emailed: !!result.emailed }));

  const shouldAlert = result.status === 'fail' || (result.status === 'warn' && notify === 'warn');
  if (shouldAlert && !result.emailed && env.ALERT_WEBHOOK_URL) {
    const lines = (result.checks || []).filter((c) => c.status !== 'ok').map((c) => `${c.name}: ${c.message}`);
    await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { Title: `Paxros booking ${String(result.status).toUpperCase()}`, Priority: result.status === 'fail' ? 'high' : 'default' },
      body: lines.join('\n') || 'Booking page check failed',
    }).catch((e) => console.log('webhook failed', e.message));
  }
  return result;
}

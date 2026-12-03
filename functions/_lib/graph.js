// Microsoft Graph client using the app's own credentials (client credentials flow).
// There is no user sign-in and no refresh token: a fresh access token is requested
// whenever the cached one is missing or within 5 minutes of expiring.
//
// Required Cloudflare secrets / variables:
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, CALENDAR_USER (e.g. nathan.victor@paxros.com)

let cached = { token: null, expires: 0, key: '' };

export class GraphError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

export function missingSettings(env) {
  return ['MS_TENANT_ID', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET', 'CALENDAR_USER'].filter((k) => !env[k]);
}

async function getToken(env) {
  const key = `${env.MS_TENANT_ID}|${env.MS_CLIENT_ID}`;
  if (cached.token && cached.key === key && Date.now() < cached.expires - 5 * 60 * 1000) return cached.token;
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.MS_CLIENT_ID,
      client_secret: env.MS_CLIENT_SECRET,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new GraphError(`Microsoft sign-in failed: ${body.error || res.status} ${body.error_description ? body.error_description.split('\r')[0] : ''}`.trim(), res.status, body);
  }
  cached = { token: body.access_token, expires: Date.now() + (body.expires_in || 3600) * 1000, key };
  return cached.token;
}

export async function graph(env, method, path, json, attempt = 0) {
  const token = await getToken(env);
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'outlook.timezone="UTC"',
    },
    body: json ? JSON.stringify(json) : undefined,
  });
  if (res.status === 401 && attempt === 0) { cached.token = null; return graph(env, method, path, json, 1); }
  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    const wait = Math.min(Number(res.headers.get('Retry-After')) || 1, 5) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return graph(env, method, path, json, attempt + 1);
  }
  if (res.status === 202 || res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new GraphError(`Graph ${method} ${path.split('?')[0]} failed: ${body.error?.code || res.status} ${body.error?.message || ''}`.trim(), res.status, body);
  return body;
}

const user = (env) => `/users/${encodeURIComponent(env.CALENDAR_USER)}`;

// Busy intervals [{start: Date, end: Date}] on the owner's calendar.
export async function getBusy(env, start, end) {
  const body = await graph(env, 'POST', `${user(env)}/calendar/getSchedule`, {
    schedules: [env.CALENDAR_USER],
    startTime: { dateTime: start.toISOString().slice(0, 19), timeZone: 'UTC' },
    endTime: { dateTime: end.toISOString().slice(0, 19), timeZone: 'UTC' },
    availabilityViewInterval: 15,
  });
  const sched = body.value?.[0];
  if (!sched) throw new GraphError('Graph returned no schedule', 500, body);
  if (sched.error) throw new GraphError(`Calendar not readable: ${sched.error.message || sched.error.responseCode}`, 500, sched.error);
  return (sched.scheduleItems || [])
    .filter((it) => it.status && it.status !== 'free')
    .map((it) => ({ start: new Date(it.start.dateTime + 'Z'), end: new Date(it.end.dateTime + 'Z') }));
}

// Start times of meetings booked through these links (tagged "Paxros booking") in a window.
export async function listBookingStarts(env, start, end) {
  const q = new URLSearchParams({
    startDateTime: start.toISOString(), endDateTime: end.toISOString(),
    $select: 'categories,start,isCancelled', $top: '500',
  });
  const body = await graph(env, 'GET', `${user(env)}/calendarView?${q}`);
  return (body.value || [])
    .filter((e) => !e.isCancelled && (e.categories || []).includes('Paxros booking'))
    .map((e) => new Date(e.start.dateTime + 'Z'));
}

export async function createEvent(env, { subject, bodyHtml, start, end, attendee, online = true }) {
  const meeting = online ? { isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness' } : {};
  return graph(env, 'POST', `${user(env)}/events`, {
    subject,
    body: { contentType: 'HTML', content: bodyHtml },
    start: { dateTime: start.toISOString().slice(0, 19), timeZone: 'UTC' },
    end: { dateTime: end.toISOString().slice(0, 19), timeZone: 'UTC' },
    attendees: [{ emailAddress: { address: attendee.email, name: attendee.name }, type: 'required' }],
    ...meeting,
    allowNewTimeProposals: true,
    categories: ['Paxros booking'],
    showAs: 'busy',
    isReminderOn: true,
    reminderMinutesBeforeStart: 15,
  });
}

export async function sendMail(env, { to, subject, html }) {
  return graph(env, 'POST', `${user(env)}/sendMail`, {
    message: {
      subject,
      body: { contentType: 'HTML', content: html },
      toRecipients: [{ emailAddress: { address: to } }],
    },
    saveToSentItems: false,
  });
}

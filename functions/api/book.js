// POST /api/book  { type, start (ISO), name, email, answers: {id: value}, website (honeypot) }
import { getType, OWNER_TIME_ZONE } from '../_lib/config.js';
import { getBusy, listBookingStarts, createEvent, sendMail, missingSettings } from '../_lib/graph.js';
import { computeSlots, windowFor } from '../_lib/slots.js';
import { json, log, escapeHtml } from '../_lib/http.js';

const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]{2,}$/;

export async function onRequestPost({ request, env, waitUntil }) {
  let input;
  try { input = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }

  const type = getType(String(input.type || ''));
  if (!type) return json({ error: 'unknown_type' }, 404);

  // Bots fill the hidden "website" field; pretend success and do nothing.
  if (input.website) { log('honeypot', { type: type.key }); return json({ ok: true }); }

  const name = String(input.name || '').trim().slice(0, 120);
  const email = String(input.email || '').trim().slice(0, 200);
  const errors = {};
  if (!name) errors.name = 'Please add your name.';
  if (!EMAIL_RE.test(email)) errors.email = 'Please add a valid email.';
  const answers = {};
  for (const q of type.questions) {
    const v = String(input.answers?.[q.id] ?? '').trim().slice(0, q.type === 'textarea' ? 2000 : 200);
    if (q.required && !v) errors[q.id] = 'Required.';
    answers[q.id] = v;
  }
  if (Object.keys(errors).length) return json({ error: 'invalid', fields: errors }, 422);

  const start = new Date(String(input.start || ''));
  if (Number.isNaN(start.getTime())) return json({ error: 'bad_time' }, 400);
  if (missingSettings(env).length) return json({ error: 'unavailable' }, 503);

  try {
    // Re-check the calendar right before booking so two people can't take the same slot.
    const now = new Date();
    const { start: windowStart, end: windowEnd } = windowFor(type, now);
    const [busy, starts] = await Promise.all([
      getBusy(env, windowStart, windowEnd),
      listBookingStarts(env, new Date(now.getTime() - 24 * 3600 * 1000), windowEnd),
    ]);
    if (!computeSlots(type, now, busy, starts).includes(start.toISOString())) {
      return json({ error: 'slot_taken' }, 409);
    }

    const end = new Date(start.getTime() + type.minutes * 60 * 1000);
    const detailRows = type.questions
      .map((q) => `<p><strong>${escapeHtml(q.label)}</strong><br>${escapeHtml(answers[q.id] || '—').replace(/\n/g, '<br>')}</p>`)
      .join('');
    const firm = answers.firm ? ` (${answers.firm})` : '';
    const event = await createEvent(env, {
      subject: type.online ? `${type.title}: ${name}${firm} + Paxros` : `${type.title}: ${name}`,
      bodyHtml: `<p>${escapeHtml(type.description)}</p>${detailRows}<p>Booked through paxros.com/book. Need a different time? Reply to this invite or email nathan.victor@paxros.com.</p>`,
      start, end, attendee: { name, email }, online: type.online,
    });
    log('booked', { type: type.key, start: start.toISOString(), eventId: event?.id });

    // A heads-up to the owner. Failure here doesn't undo the booking.
    const when = start.toLocaleString('en-US', { timeZone: OWNER_TIME_ZONE, dateStyle: 'full', timeStyle: 'short' });
    waitUntil(sendMail(env, {
      to: env.CALENDAR_USER,
      subject: `New booking: ${type.title} with ${name}${firm}`,
      html: `<p><strong>${escapeHtml(type.title)}</strong> on ${escapeHtml(when)} MT</p><p>${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>${detailRows}`,
    }).catch((e) => log('notify_owner_failed', { message: e.message })));

    return json({ ok: true, start: start.toISOString(), end: end.toISOString(), joinUrl: event?.onlineMeeting?.joinUrl || null });
  } catch (err) {
    log('book_error', { type: type.key, message: err.message, status: err.status });
    return json({ error: 'unavailable' }, 503);
  }
}

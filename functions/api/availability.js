// GET /api/availability?type=strategy  →  { type, slots: [ISO strings] }
import { getType, publicType } from '../_lib/config.js';
import { getBusy, listBookingStarts, missingSettings } from '../_lib/graph.js';
import { computeSlots, windowFor } from '../_lib/slots.js';
import { json, log } from '../_lib/http.js';

export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get('type') || 'strategy';
  const type = getType(key);
  if (!type) return json({ error: 'unknown_type' }, 404);

  const missing = missingSettings(env);
  if (missing.length) {
    log('availability_not_configured', { missing });
    return json({ type: publicType(type), slots: [], unavailable: true }, 503);
  }

  try {
    const now = new Date();
    const { start, end } = windowFor(type, now);
    const dayStart = new Date(now.getTime() - 24 * 3600 * 1000);
    const [busy, starts] = await Promise.all([getBusy(env, start, end), listBookingStarts(env, dayStart, end)]);
    const slots = computeSlots(type, now, busy, starts);
    return json({ type: publicType(type), slots }, 200, { 'Cache-Control': 'private, max-age=30' });
  } catch (err) {
    log('availability_error', { message: err.message, status: err.status });
    return json({ type: publicType(type), slots: [], unavailable: true }, 503);
  }
}

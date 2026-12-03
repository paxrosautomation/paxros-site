import { OWNER_TIME_ZONE } from './config.js';
import { zoneDays, zonedToUtc, hhmm, dateKey } from './time.js';

const MIN = 60 * 1000;

// The window to ask the calendar about for a type.
export function windowFor(type, now) {
  const start = new Date(now.getTime() + type.minNoticeHours * 60 * MIN);
  const end = new Date(now.getTime() + (type.maxDaysAhead + 1) * 24 * 60 * MIN);
  return { start, end };
}

// Open start times for a type.
// busy: [{start, end}] from the calendar; bookingStarts: [Date] of meetings booked via links.
export function computeSlots(type, now, busy, bookingStarts) {
  const tz = OWNER_TIME_ZONE;
  const earliest = new Date(now.getTime() + type.minNoticeHours * 60 * MIN);
  const lenMs = type.minutes * MIN;
  const bufMs = type.bufferMinutes * MIN;
  const stepMs = type.slotStepMinutes * MIN;

  const perDay = {};
  for (const s of bookingStarts) { const k = dateKey(s, tz); perDay[k] = (perDay[k] || 0) + 1; }

  const blocked = busy.map((b) => ({ start: b.start.getTime() - bufMs, end: b.end.getTime() + bufMs }));
  const clashes = (s, e) => blocked.some((b) => s < b.end && e > b.start);

  const slots = [];
  for (const d of zoneDays(now, type.maxDaysAhead + 1, tz)) {
    const ranges = type.hours[d.weekday];
    if (!ranges) continue;
    const key = `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
    if ((perDay[key] || 0) >= type.maxPerDay) continue;
    if ((type.blockedDates || []).includes(key)) continue;
    for (const [from, to] of ranges) {
      const a = hhmm(from), b = hhmm(to);
      const rangeStart = zonedToUtc(d.year, d.month, d.day, a.h, a.m, tz).getTime();
      const rangeEnd = zonedToUtc(d.year, d.month, d.day, b.h, b.m, tz).getTime();
      for (let t = rangeStart; t + lenMs <= rangeEnd; t += stepMs) {
        if (t < earliest.getTime()) continue;
        if (clashes(t, t + lenMs)) continue;
        slots.push(new Date(t).toISOString());
      }
    }
  }
  return slots;
}

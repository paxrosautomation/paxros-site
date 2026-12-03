// Time zone helpers with no dependencies. All instants are JS Dates (UTC inside).

const dtfCache = new Map();
function dtf(timeZone) {
  if (!dtfCache.has(timeZone)) {
    dtfCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
    }));
  }
  return dtfCache.get(timeZone);
}

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Wall-clock parts of an instant in a time zone.
export function partsInZone(date, timeZone) {
  const p = {};
  for (const { type, value } of dtf(timeZone).formatToParts(date)) p[type] = value;
  return {
    year: +p.year, month: +p.month, day: +p.day,
    hour: +p.hour, minute: +p.minute, second: +p.second,
    weekday: WEEKDAYS[p.weekday],
  };
}

// Offset (ms) of the zone from UTC at an instant.
function offsetAt(date, timeZone) {
  const p = partsInZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// The instant when the wall clock in timeZone shows the given date and time.
// For times skipped by a DST change, the result moves forward to a valid time.
export function zonedToUtc(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let ts = guess - offsetAt(new Date(guess), timeZone);
  ts = guess - offsetAt(new Date(ts), timeZone);
  return new Date(ts);
}

// "YYYY-MM-DD" of an instant in a zone.
export function dateKey(date, timeZone) {
  const p = partsInZone(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

// Calendar days (in the zone) from the day of `from` for `count` days.
export function zoneDays(from, count, timeZone) {
  const p = partsInZone(from, timeZone);
  const out = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day + i));
    out.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() });
  }
  return out;
}

export function hhmm(s) {
  const [h, m] = s.split(':').map(Number);
  return { h, m };
}

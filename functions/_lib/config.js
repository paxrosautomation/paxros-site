// Booking settings. Edit this file to change hours, lengths or add a new link.
// Every meeting type checks the same calendar, so a booked slot disappears from all links.
//
// Days: 0 = Sunday ... 6 = Saturday. Hours are in OWNER_TIME_ZONE, "HH:MM" 24-hour.
// A new type becomes live at paxros.com/book/<key> (the "strategy" type is also paxros.com/book).

export const OWNER_TIME_ZONE = 'America/Denver';

// Defaults every type inherits unless it overrides them.
const DEFAULTS = {
  slotStepMinutes: 15,     // how often a start time is offered (every 15 min)
  bufferMinutes: 15,       // kept free before and after every meeting on the calendar
  minNoticeHours: 24,      // earliest bookable time from now
  maxDaysAhead: 30,        // how far ahead people can book
  maxPerDay: 4,            // cap on meetings booked through these links per day
  blockedDates: ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01'], // "YYYY-MM-DD", no bookings
  online: true,            // true: Teams meeting in the invite; false: in person / no Teams link
  hours: {                 // when this type may be booked (weekdays)
    1: [['06:00', '21:00']],
    2: [['06:00', '21:00']],
    3: [['06:00', '21:00']],
    4: [['06:00', '21:00']],
    5: [['06:00', '21:00']],
  },
};

export const MEETING_TYPES = {
  strategy: {
    title: '15-minute intro call',
    eyebrow: 'Intro call',
    headline: "Let's talk about how your firm works, prices and staffs.",
    description: 'A short conversation with Nate Victor about where AI is changing the work at your firm, and what to do about it first. No pitch deck.',
    minutes: 15,
    listed: true,
    questions: [
      { id: 'firm', label: 'Firm name', type: 'text', required: true },
      { id: 'focus', label: 'What would you like to talk about?', type: 'textarea', required: false },
    ],
  },
  diagnostic: {
    title: 'Diagnostic kickoff',
    eyebrow: 'Diagnostic',
    headline: 'Kick off your Paxros diagnostic.',
    description: 'A 60-minute working session to map where time goes today and agree on what the diagnostic will measure.',
    minutes: 60,
    listed: false,
    minNoticeHours: 48,
    questions: [
      { id: 'firm', label: 'Firm name', type: 'text', required: true },
      { id: 'attendees', label: 'Who else will join? (names and emails)', type: 'textarea', required: false },
    ],
  },
  advisory: {
    title: 'Executive advisory session',
    eyebrow: 'Clients',
    headline: 'Monthly executive advisory.',
    description: 'Your monthly strategy session: pricing, staffing and the AI roadmap.',
    minutes: 60,
    listed: false,
    minNoticeHours: 12,
    questions: [
      { id: 'firm', label: 'Firm name', type: 'text', required: true },
      { id: 'agenda', label: 'Topics for this session', type: 'textarea', required: false },
    ],
  },
  enablement: {
    title: 'Team enablement session',
    eyebrow: 'Clients',
    headline: 'Weekly team enablement.',
    description: 'A hands-on session for your team on the tools and workflows we are rolling out.',
    minutes: 45,
    listed: false,
    minNoticeHours: 12,
    questions: [
      { id: 'firm', label: 'Firm name', type: 'text', required: true },
      { id: 'agenda', label: 'What should we cover?', type: 'textarea', required: false },
    ],
  },
  hangout: {
    title: 'Hang out with Nate',
    eyebrow: 'Friends',
    headline: "Let's hang out.",
    description: "Grab a time that works and I'll see you there.",
    minutes: 60,
    listed: false,
    online: false,
    minNoticeHours: 12,
    hours: {               // every day, weekends included
      0: [['06:00', '21:00']], 1: [['06:00', '21:00']], 2: [['06:00', '21:00']],
      3: [['06:00', '21:00']], 4: [['06:00', '21:00']], 5: [['06:00', '21:00']],
      6: [['06:00', '21:00']],
    },
    questions: [
      { id: 'plan', label: 'What are we doing? (and where)', type: 'textarea', required: false },
    ],
  },
};

export function getType(key) {
  const t = MEETING_TYPES[key];
  if (!t) return null;
  return { key, ...DEFAULTS, ...t, hours: t.hours || DEFAULTS.hours };
}

// What the browser is allowed to see about a type.
export function publicType(t) {
  return {
    key: t.key, title: t.title, eyebrow: t.eyebrow, headline: t.headline,
    description: t.description, minutes: t.minutes, questions: t.questions, online: t.online,
    ownerTimeZone: OWNER_TIME_ZONE,
  };
}

# paxros.com

The website and booking system for [Paxros](https://paxros.com), built with Claude Code and running on Cloudflare Pages.

## What it does

- **Marketing site** (`index.html`): a single, fast static page in the Paxros brand.
- **Custom booking system** (`/book`): replaces Calendly. Visitors pick a meeting type and time; the site checks real availability in Microsoft 365 and books the meeting, with a Teams link, straight onto the calendar.
- **Health monitoring** (`workers/booking-health`): a scheduled Cloudflare Worker checks the booking system every 6 hours and emails an alert if anything fails or a credential is close to expiring.

## How it works

| Part | Tech |
| --- | --- |
| Front end | HTML, CSS, vanilla JavaScript |
| API | Cloudflare Pages Functions (`functions/api/availability.js`, `book.js`, `health.js`) |
| Calendar | Microsoft Graph API with app-only OAuth2 (client credentials) |
| Scheduling rules | `functions/_lib/config.js`: hours, buffers, notice, daily caps, blocked dates per meeting type |
| Monitoring | Cloudflare Worker on a cron schedule |
| Deploys | Push to `main` → Cloudflare redeploys in about a minute |

No credentials live in this repository. Tenant ID, client ID, client secret and health key are stored as encrypted Cloudflare environment secrets. Setup steps are in `BOOKING-SETUP.md`.

## Built with AI

Planned, written, tested and deployed with Claude Code, using a human-in-the-loop workflow: I set the requirements and review every change; Claude writes and ships the code.

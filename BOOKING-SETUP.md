# Paxros booking page: setup

The booking page lives at `paxros.com/book` (intro call) and `paxros.com/book/<type>` for the
other meeting types. All types read and write one calendar: `nathan.victor@paxros.com`.

| Path | What it is |
|---|---|
| `book/index.html` | The page people see |
| `functions/api/availability.js` | Open times for a meeting type |
| `functions/api/book.js` | Re-checks the slot, creates the Outlook event with a Teams link, emails you |
| `functions/api/health.js` | Health check (`paxros.com/api/health`) |
| `functions/_lib/config.js` | **Edit this** for hours, lengths, buffers, blackout dates, new links |
| `workers/booking-health/` | A small separate Worker that runs the health check every 6 hours |

There are no refresh tokens. The site signs in to Microsoft with its own app credentials, asking for
a fresh token as needed. The only thing that ever expires is the client secret (step 1.4),
and the health check warns you 30 days ahead.

---

## 1. Register the app in Microsoft Entra (about 10 minutes)

Go to https://entra.microsoft.com and sign in as nathan.victor@paxros.com.

1. **Applications → App registrations → New registration.**
   Name: `Paxros Booking`. Supported account types: *Accounts in this organizational directory only*.
   No redirect URI. Click **Register**.
2. On the app's **Overview**, copy the **Application (client) ID** and **Directory (tenant) ID**.
3. **API permissions → Add a permission → Microsoft Graph → Application permissions.**
   Add `Calendars.ReadWrite` and `Mail.Send`. Then click **Grant admin consent for Paxros**.
   (Mail.Send is only used to email *you*: new-booking notices and health alerts.)
4. **Certificates & secrets → Client secrets → New client secret.** Description `Cloudflare`,
   expires **24 months**. Copy the **Value** right away (it is shown once) and note the expiry date.

### Optional but recommended: limit the app to your mailbox only

Today you are the only mailbox in the tenant, so this matters once you add anyone else.
In Exchange Online PowerShell (`Connect-ExchangeOnline`):

```powershell
New-DistributionGroup -Name "Paxros Booking Mailboxes" -Type Security -Members nathan.victor@paxros.com
New-ApplicationAccessPolicy -AppId <client id> -PolicyScopeGroupId "Paxros Booking Mailboxes" -AccessRight RestrictAccess -Description "Booking app: Nate's calendar only"
```

## 2. Add the settings to Cloudflare Pages

Cloudflare dashboard → **Workers & Pages → (the paxros.com Pages project) → Settings →
Variables and Secrets**. Add each one for **Production** and **Preview**:

| Name | Value | Type |
|---|---|---|
| `MS_TENANT_ID` | Directory (tenant) ID | Text |
| `MS_CLIENT_ID` | Application (client) ID | Text |
| `MS_CLIENT_SECRET` | The secret **Value** | **Secret** |
| `CALENDAR_USER` | `nathan.victor@paxros.com` | Text |
| `SECRET_EXPIRES` | The secret's expiry date, `YYYY-MM-DD` | Text |
| `HEALTH_KEY` | Any long random string (a password generator works) | **Secret** |

Then redeploy (Deployments → latest → Retry deployment) so the settings take effect.

## 3. Turn on the 6-hour health check

Cloudflare → **Workers & Pages → Create → Import a repository** → `paxros-site`.
Set **Root directory** to `workers/booking-health` and deploy. Cloudflare reads the
schedule from `wrangler.toml`. Then in that Worker's **Settings → Variables and Secrets** add:

- `HEALTH_KEY`: the same value as in step 2 (Secret)
- `ALERT_WEBHOOK_URL` (optional): a backup alert channel for when Microsoft sign-in itself is
  broken and email can't go out. Easiest: install the free **ntfy** phone app, subscribe to a
  long random topic name, and set this to `https://ntfy.sh/<that topic>`.

What it does: every 6 hours it calls `paxros.com/api/health`. A **fail** emails you right away;
a **warn** (secret expiring, few open times) emails you once a day.

## 4. Test, then go live

1. On the preview deployment for the `booking-page` branch, open `/api/health`. It should
   say `"status": "ok"`.
2. Open `/book`, book a test meeting with a personal email, and check that the invite with
   the Teams link arrives and that the event is on your calendar. Delete it afterwards.
3. Merge the branch to make it live, and switch the homepage's "Book" buttons from Calendly to `/book`.

## Renewing the secret (every 2 years, about 5 minutes)

Entra → App registrations → Paxros Booking → Certificates & secrets → New client secret.
Put the new value in `MS_CLIENT_SECRET`, the new date in `SECRET_EXPIRES`, redeploy, then
delete the old secret in Entra.

## Changing hours or adding a link

Edit `functions/_lib/config.js`. Each entry in `MEETING_TYPES` is a link:
`paxros.com/book/<key>`. Types marked `listed: false` aren't linked from the site but anyone
who has the URL can open them.

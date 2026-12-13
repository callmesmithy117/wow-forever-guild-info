# Architecture

This branch is a parallel backend for the WoW: Forever raid roster. It is not deployed. `main` still serves the static GitHub Pages site from the repository root (`index.html`, `app.js`, `signup.html`). Do not merge this branch, and do not run `wrangler deploy`.

The new UI lives in `public/` and is served by the Worker or the Node process, not by GitHub Pages.

## Shape

```text
public/                         static roster + signup UI
src/core/                       Hono app, validation, Mountain Time schedule
src/auth/                       Discord OAuth + HMAC cookies
src/db/sql.ts                   parameterized SQL shared by both drivers
src/db/repository.ts            RosterRepository
src/db/d1.ts                    Cloudflare D1 adapter
src/db/sqlite.ts                Node.js node:sqlite adapter
src/adapters/cloudflare.ts      Worker entry (API + ASSETS binding)
src/adapters/node.ts            Node HTTP server + public/
migrations/0001_init.sql        one schema for D1 and self-hosted SQLite
```

Routes are Web `Request` / `Response` handlers on [Hono](https://hono.dev). Cloudflare calls `createApp().fetch(request)`. Node does the same through `@hono/node-server` and then serves `public/` for every other path. Moving hosts does not mean rewriting routes.

## Schedule

Raid time is **18:00–23:00 America/Denver**, in 30-minute steps. `start_min` and `end_min` are minutes from midnight in that zone (`1080` through `1380`). The signup dropdowns ask `/api/schedule/slots?time_zone=PT` (or MT, CT, ET, AKT, HT) and label those same minutes in the player’s zone, including a `(+1)` when the local clock falls on the next calendar day.

`day_of_week` is **0 = Monday … 6 = Sunday**.

`Yes` and `Maybe` require `start_min < end_min` on that grid. `No` stores null times. The heatmap treats each stored window as a Mountain Time clock on that weekday and converts the overlap into the viewer’s zone.

## Data

| Table | What it holds |
| --- | --- |
| `users` | Discord account. `discord_id` is the primary key. `is_officer` is 0/1. |
| `raiders` | One character. `character_name` is unique, case-insensitive. `notes` is private. |
| `raider_availability` | One row per character per day. Primary key `(raider_id, day_of_week)`. |
| `guild_settings` | Key/value. `banner_title` is the header on the roster. |

`RosterRepository` is the only thing that talks to those tables. Both adapters execute the strings in `src/db/sql.ts` with bound parameters. The Node adapter wraps multi-statement writes in a SQLite transaction. D1 runs the same statements in order; Cloudflare does not expose an arbitrary `BEGIN` around application code, so production cutovers should use the Node adapter (or `wrangler d1 export`) when a single atomic import matters.

## HTTP API

Public:

- `GET /api/health`
- `GET /api/meta`
- `GET /api/schedule/slots?time_zone=MT`
- `GET /api/settings/banner`
- `GET /api/roster` — character, class, role, specs, spec notes, level, time zone, and per-day availability. No Discord id, username, global name, or private notes.

Session, HMAC-SHA256 over a JSON payload, cookie `__Host-wf_session`:

- `GET /api/auth/login`
- `GET /api/auth/callback`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/raiders/mine`
- `POST /api/raiders`
- `GET|PUT|DELETE /api/raiders/:id`

The cookie is `HttpOnly; Secure; SameSite=Lax; Path=/` and uses the `__Host-` prefix, so browsers will not accept it without `Secure` and a host-only path. OAuth `state` is a second signed cookie, `__Host-wf_oauth_state`, checked with a constant-time compare.

Players can only change characters they own. Officers can change any character. `PUT /api/settings/banner` and `GET /api/admin/roster` are officer-only. The admin payload adds `notes`, `owner_discord_id`, `owner_username`, and `owner_global_name`.

A missing or short `SESSION_SECRET` does not turn those routes on. `/api/roster` still works.

## Discord

Standard authorization-code flow. Environment variables, never committed:

- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_REDIRECT_URI`
- `SESSION_SECRET` (at least 16 characters)
- `DISCORD_GUILD_ID` (optional)
- `DISCORD_OFFICER_ROLE_IDS` (optional, comma-separated, requires the guild id)

When the guild id is set, login calls `GET /users/@me/guilds/{guild.id}/member` with the `guilds.members.read` scope and rejects anyone Discord says is not a member. No bot token is required. When officer role ids are set, `is_officer` is refreshed from those roles on every login. When they are not set, a manual `is_officer` flag in the database is left alone so a self-hosted guild can bootstrap an officer before role ids are known.

## Import

`scripts/import-csv.ts` reads a Google Sheet CSV export. Header cells may contain the banner sentence as long as they end in `Character Name` or `Discord Name`. Legacy weeknight and weekend clocks are interpreted in the raider’s time zone and snapped onto the Mountain raid window. Weekend clocks left blank copy the weeknight window. Per-day `Mon Start` / `Mon End` columns (clocks or raw Mountain minutes) override that. Notes stay in `raiders.notes` and do not appear on `GET /api/roster`.

`npm run seed:demo` inserts four fictional characters so the UI can be opened locally. It does not contain guild data.

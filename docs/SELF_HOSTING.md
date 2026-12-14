# Self-hosting

The Node server runs the same app as the Cloudflare Worker. Same environment variables, same `migrations/0001_init.sql`, same `public/` files. This branch is not deployed. Nothing here should be pointed at the live GitHub Pages hostname until you choose to cut over.

## Run it locally

```bash
cp .env.example .env
# Fill DISCORD_* and SESSION_SECRET. Generate the secret with:
#   openssl rand -base64 32
npm install
npm test
npm run seed:demo
npm start
```

Open `http://localhost:8787`. The API is `/api/*`. Static files come from `public/`.

Node 22 or newer is required. The process starts with `--experimental-sqlite` because the driver is Node’s built-in `node:sqlite` (`DatabaseSync`). The SQL is the same file D1 applies.

## Discord

In the Discord developer portal, create an application and add a redirect:

- Local: `http://localhost:8787/api/auth/callback`
- Production: `https://<your-host>/api/auth/callback`

That exact string must be `DISCORD_REDIRECT_URI`. OAuth scopes are `identify`, plus `guilds.members.read` when `DISCORD_GUILD_ID` is set. Copy the client id and secret into `.env`. Do not commit `.env`.

Set `DISCORD_GUILD_ID` so only guild members can sign in. Set `DISCORD_OFFICER_ROLE_IDS` to the officer role snowflakes (comma-separated) so login updates `is_officer`. To bootstrap an officer before those role ids exist:

```sql
UPDATE users SET is_officer = 1 WHERE discord_id = '<discord snowflake>';
```

A later login will overwrite that flag once `DISCORD_OFFICER_ROLE_IDS` is set.

Cookies are `__Host-` + `Secure`. Browsers accept that on `http://localhost`. Any other host needs HTTPS.

## Docker

```bash
cp .env.example .env
docker compose up --build
```

The database file is `/data/roster.sqlite` on the `roster-data` volume. Import a CSV into that file from the host, or run the importer inside the container against the same path:

```bash
npm run import:csv -- --csv ./roster.csv --db ./data/roster.sqlite
```

Copy the resulting file onto the volume, or mount the host directory over `/data` for a one-off import.

## Cloudflare, when you are ready (not now)

Do not run `wrangler deploy` on this branch.

1. Create a D1 database and replace `database_id` in `wrangler.toml`.
2. Apply the schema: `npx wrangler d1 migrations apply wow-forever-roster --local` while experimenting, and the remote database only when you mean to.
3. Put `DISCORD_CLIENT_SECRET` and `SESSION_SECRET` in Wrangler secrets (`npx wrangler secret put ...`). Leave them out of `wrangler.toml`. The `[vars]` block is only for non-secret placeholders.
4. Set `DISCORD_REDIRECT_URI` to the Worker or Pages origin plus `/api/auth/callback`.
5. Static files are the `[assets]` directory `public/`. API requests are handled in `src/adapters/cloudflare.ts`. Everything else is passed to the `ASSETS` binding.

## Move a D1 database to the container

When a Cloudflare database actually has data you want to keep:

```bash
npx wrangler d1 export wow-forever-roster --remote --output ./roster.sql
```

Load that dump into the SQLite file the container uses:

```bash
sqlite3 roster.sqlite < roster.sql
```

Copy `roster.sqlite` onto the `roster-data` volume (or bind-mount its directory at `/data`) and keep `SQLITE_PATH=/data/roster.sqlite`. On boot the Node process runs `migrations/0001_init.sql` (`CREATE TABLE IF NOT EXISTS` and `INSERT OR IGNORE` for the banner), so an already-populated file is left in place.

Point `DISCORD_REDIRECT_URI` at the new origin before sending players to it. The signed session cookie is host-only, so everyone signs in once on the new host.

Stop using the Google Sheet only after the CSV import (`npm run import:csv`) or the D1 export has been checked against `/api/roster`. The public payload must not contain Discord handles or the Notes column. `GET /api/admin/roster` as an officer is the view that still has them.

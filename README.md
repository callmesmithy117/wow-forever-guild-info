# WoW: Forever

## Parallel backend (this branch)

This branch is **undeployed parallel development**. Do not merge it to `main`, and do not deploy it. The live raid roster stays the static GitHub Pages site on `main`.

The new app (`src/`, `public/`, `migrations/`) is a Cloudflare Workers + D1 backend with Discord OAuth. The same Hono app and SQLite schema run under Node.js for a later move off Cloudflare. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

```bash
npm install
npm test
npm start
```

## Live site (main)

Live raid roster and availability for the guild. `index.html`, `styles.css`, and `app.js` at the repository root are the static site: the browser reads the Roster tab of the guild Google Sheet directly. There is no build step. Those root files are unchanged on purpose.

GitHub Pages can serve this repository from the `main` branch at `/`. `.nojekyll` is included so Pages publishes the files as-is.

Sign up or update a character with the form linked from the page. Times are stored in each raider’s own time zone and converted when you switch the viewer zone (Mountain Time by default).

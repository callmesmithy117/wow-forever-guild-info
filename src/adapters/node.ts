import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../core/app.js";
import { openSqlite } from "../db/sqlite.js";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));
const dbPath = resolve(process.env.SQLITE_PATH || `${packageRoot}/data/roster.sqlite`);
process.chdir(packageRoot);

const sqlite = openSqlite(dbPath);
await sqlite.migrate();

const api = createApp({
  repo: sqlite.repo,
  env: {
    DISCORD_CLIENT_ID: process.env.DISCORD_CLIENT_ID,
    DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET,
    DISCORD_REDIRECT_URI: process.env.DISCORD_REDIRECT_URI,
    SESSION_SECRET: process.env.SESSION_SECRET,
    DISCORD_GUILD_ID: process.env.DISCORD_GUILD_ID,
    DISCORD_OFFICER_ROLE_IDS: process.env.DISCORD_OFFICER_ROLE_IDS,
  },
});

const app = new Hono();
app.all("/api/*", (c) => api.fetch(c.req.raw));
app.use("*", serveStatic({ root: "./public" }));
app.notFound((c) => c.text("Not found", 404));

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || "0.0.0.0";

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`WoW: Forever roster listening on http://${info.address}:${info.port}`);
});

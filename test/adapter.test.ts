import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/adapters/cloudflare.js";
import { createD1Repository } from "../src/db/d1.js";
import { createD1Shim, migrationSql, SECRET } from "./helpers.js";

test("cloudflare adapter serves /api from D1 and everything else from assets", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const d1 = createD1Shim(db);
  await createD1Repository(d1).migrate(migrationSql());
  let assetPath = "";
  const env = {
    DB: d1,
    ASSETS: {
      async fetch(request: Request): Promise<Response> {
        assetPath = new URL(request.url).pathname;
        return new Response("static-page", { status: 200, headers: { "content-type": "text/html" } });
      },
    },
    DISCORD_CLIENT_ID: "1234567890",
    DISCORD_CLIENT_SECRET: "not-a-real-client-secret",
    DISCORD_REDIRECT_URI: "https://roster.example/api/auth/callback",
    SESSION_SECRET: SECRET,
  };
  try {
    const health = await worker.fetch(new Request("https://roster.example/api/health"), env);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });
    const page = await worker.fetch(new Request("https://roster.example/signup.html"), env);
    assert.equal(await page.text(), "static-page");
    assert.equal(assetPath, "/signup.html");
    const roster = await worker.fetch(new Request("https://roster.example/api/roster"), env);
    const body = await roster.json() as { raiders: unknown[]; banner_title: string };
    assert.deepEqual(body.raiders, []);
    assert.equal(body.banner_title, "WoW: Forever");
  } finally {
    db.close();
  }
});

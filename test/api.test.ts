import assert from "node:assert/strict";
import { test } from "node:test";
import { SESSION_COOKIE, STATE_COOKIE } from "../src/auth/session.js";
import type { EnvSource } from "../src/auth/discord.js";
import { d1App, raiderInput, sessionCookie, sqliteApp, TEST_ENV, type TestApp } from "./helpers.js";

const PUBLIC_KEYS = [
  "availability",
  "character_name",
  "class_name",
  "id",
  "level",
  "off_spec",
  "preferred_spec",
  "primary_role",
  "spec_notes",
  "time_zone",
].sort();

function discordFetch(options: { roles?: string[]; memberStatus?: number; username?: string; id?: string }): typeof fetch {
  return async (input) => {
    const url = String(input);
    if (url.includes("/oauth2/token")) {
      return Response.json({ access_token: "token-for-tests", token_type: "Bearer" });
    }
    if (url.endsWith("/users/@me")) {
      return Response.json({
        id: options.id ?? "42",
        username: options.username ?? "raidlead",
        global_name: "Raid Lead",
        avatar: "hash",
      });
    }
    if (url.includes("/guilds/") && url.endsWith("/member")) {
      const status = options.memberStatus ?? 200;
      if (status !== 200) return new Response("nope", { status });
      return Response.json({ roles: options.roles ?? [] });
    }
    return new Response("missing", { status: 404 });
  };
}

function cookiePair(response: Response, name: string): string | null {
  const row = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`));
  if (!row) return null;
  const first = row.split(";")[0] ?? "";
  return first.slice(name.length + 1);
}

async function runHttpSuite(label: string, open: (env?: EnvSource, fetchImpl?: typeof fetch) => Promise<TestApp>): Promise<void> {
  test(`${label} hides discord identity and notes from the public roster`, async () => {
    const ctx = await open();
    try {
      await ctx.repo.upsertUser({ discord_id: "secret-discord-id", username: "SecretHandle", global_name: "Secret Name", avatar: null, is_officer: false });
      await ctx.repo.upsertUser({ discord_id: "officer-id", username: "OfficerHandle", global_name: null, avatar: null, is_officer: true });
      await ctx.repo.createRaider("secret-discord-id", raiderInput({ notes: "SECRET_NOTE_ALPHA", spec_notes: "public spec note" }));
      const response = await ctx.app.request("/api/roster");
      const body = await response.json() as { raiders: Record<string, unknown>[] };
      assert.equal(response.status, 200);
      const encoded = JSON.stringify(body);
      assert.equal(encoded.includes("SECRET_NOTE_ALPHA"), false);
      assert.equal(encoded.includes("secret-discord-id"), false);
      assert.equal(encoded.includes("SecretHandle"), false);
      assert.equal(encoded.includes("Secret Name"), false);
      assert.deepEqual(Object.keys(body.raiders[0] ?? {}).sort(), PUBLIC_KEYS);
      assert.equal(body.raiders[0]?.spec_notes, "public spec note");

      const denied = await ctx.app.request("/api/admin/roster", { headers: { cookie: await sessionCookie("secret-discord-id") } });
      assert.equal(denied.status, 403);
      assert.equal((await denied.text()).includes("SECRET_NOTE_ALPHA"), false);

      const allowed = await ctx.app.request("/api/admin/roster", { headers: { cookie: await sessionCookie("officer-id") } });
      const admin = await allowed.json() as { raiders: Record<string, unknown>[] };
      assert.equal(allowed.status, 200);
      assert.equal(admin.raiders[0]?.notes, "SECRET_NOTE_ALPHA");
      assert.equal(admin.raiders[0]?.owner_discord_id, "secret-discord-id");
      assert.equal(admin.raiders[0]?.owner_username, "SecretHandle");
    } finally {
      ctx.close();
    }
  });

  test(`${label} enforces ownership and per-day availability updates`, async () => {
    const ctx = await open();
    try {
      await ctx.repo.upsertUser({ discord_id: "player-a", username: "a", global_name: null, avatar: null, is_officer: false });
      await ctx.repo.upsertUser({ discord_id: "player-b", username: "b", global_name: null, avatar: null, is_officer: false });
      await ctx.repo.upsertUser({ discord_id: "officer-id", username: "off", global_name: null, avatar: null, is_officer: true });
      const cookieA = await sessionCookie("player-a");
      const cookieB = await sessionCookie("player-b");
      const cookieO = await sessionCookie("officer-id");

      const anon = await ctx.app.request("/api/raiders", { method: "POST", body: JSON.stringify(raiderInput()), headers: { "content-type": "application/json" } });
      assert.equal(anon.status, 401);

      const created = await ctx.app.request("/api/raiders", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieA },
        body: JSON.stringify(raiderInput({ notes: "only mine" })),
      });
      assert.equal(created.status, 201);
      const raider = await created.json() as { id: number; notes: string; availability: { day_of_week: number; status: string; start_min: number | null }[] };
      assert.equal(raider.notes, "only mine");
      assert.equal(raider.availability.length, 7);

      const stolen = await ctx.app.request(`/api/raiders/${raider.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: cookieB },
        body: JSON.stringify(raiderInput({ character_name: "Stolen Name", notes: "hijack" })),
      });
      assert.equal(stolen.status, 403);
      assert.equal((await stolen.text()).includes("hijack"), false);

      const peeked = await ctx.app.request(`/api/raiders/${raider.id}`, { headers: { cookie: cookieB } });
      assert.equal(peeked.status, 403);

      const next = raiderInput({
        notes: "only mine",
        availability: raiderInput().availability.map((day) => {
          if (day.day_of_week === 0) return { day_of_week: 0, status: "No" as const, start_min: null, end_min: null };
          if (day.day_of_week === 5) return { day_of_week: 5, status: "Yes" as const, start_min: 18 * 60, end_min: 21 * 60 };
          return day;
        }),
      });
      const saved = await ctx.app.request(`/api/raiders/${raider.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: cookieA },
        body: JSON.stringify(next),
      });
      assert.equal(saved.status, 200);
      const updated = await saved.json() as { availability: { day_of_week: number; status: string; start_min: number | null; end_min: number | null }[] };
      const monday = updated.availability.find((day) => day.day_of_week === 0);
      const saturday = updated.availability.find((day) => day.day_of_week === 5);
      assert.deepEqual(monday, { day_of_week: 0, status: "No", start_min: null, end_min: null });
      assert.deepEqual(saturday, { day_of_week: 5, status: "Yes", start_min: 18 * 60, end_min: 21 * 60 });

      const invalid = await ctx.app.request(`/api/raiders/${raider.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: cookieA },
        body: JSON.stringify(raiderInput({
          availability: raiderInput().availability.map((day) => day.day_of_week === 2
            ? { day_of_week: 2, status: "Yes", start_min: 1081, end_min: 1380 }
            : day),
        })),
      });
      assert.equal(invalid.status, 400);

      const officerEdit = await ctx.app.request(`/api/raiders/${raider.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: cookieO },
        body: JSON.stringify(raiderInput({ level: 42, notes: "officer note" })),
      });
      assert.equal(officerEdit.status, 200);
      assert.equal((await officerEdit.json() as { level: number }).level, 42);

      const blockedDelete = await ctx.app.request(`/api/raiders/${raider.id}`, { method: "DELETE", headers: { cookie: cookieB } });
      assert.equal(blockedDelete.status, 403);
      const removed = await ctx.app.request(`/api/raiders/${raider.id}`, { method: "DELETE", headers: { cookie: cookieA } });
      assert.equal(removed.status, 204);
      assert.equal((await (await ctx.app.request("/api/roster")).json() as { raiders: unknown[] }).raiders.length, 0);
    } finally {
      ctx.close();
    }
  });

  test(`${label} lets officers update the banner and rejects everyone else`, async () => {
    const ctx = await open();
    try {
      await ctx.repo.upsertUser({ discord_id: "player-a", username: "a", global_name: null, avatar: null, is_officer: false });
      await ctx.repo.upsertUser({ discord_id: "officer-id", username: "off", global_name: null, avatar: null, is_officer: true });
      const anon = await ctx.app.request("/api/settings/banner", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ banner_title: "Nope" }),
      });
      assert.equal(anon.status, 401);
      const player = await ctx.app.request("/api/settings/banner", {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: await sessionCookie("player-a") },
        body: JSON.stringify({ banner_title: "Nope" }),
      });
      assert.equal(player.status, 403);
      const officer = await ctx.app.request("/api/settings/banner", {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: await sessionCookie("officer-id") },
        body: JSON.stringify({ banner_title: "Halazzi's Kittens" }),
      });
      assert.equal(officer.status, 200);
      const banner = await (await ctx.app.request("/api/settings/banner")).json() as { banner_title: string };
      assert.equal(banner.banner_title, "Halazzi's Kittens");
    } finally {
      ctx.close();
    }
  });
}

await runHttpSuite("sqlite", async (env) => sqliteApp(env));
await runHttpSuite("d1", async (env) => d1App(env));

test("discord login sets a signed Secure cookie and records the officer role", async () => {
  const officerEnv: EnvSource = { ...TEST_ENV, DISCORD_GUILD_ID: "guild-1", DISCORD_OFFICER_ROLE_IDS: "111,222" };
  const ctx = await sqliteApp(officerEnv, discordFetch({ roles: ["999", "222"], id: "42", username: "raidlead" }));
  try {
    const start = await ctx.app.request("/api/auth/login?return=https://evil.example/phish");
    assert.equal(start.status, 302);
    const setCookie = start.headers.getSetCookie().join("\n");
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, new RegExp(STATE_COOKIE));
    const location = start.headers.get("location") ?? "";
    assert.match(location, /^https:\/\/discord\.com\/api\/oauth2\/authorize/);
    assert.match(location, /guilds\.members\.read/);
    const state = new URL(location).searchParams.get("state");
    const sealed = cookiePair(start, STATE_COOKIE);
    assert.ok(state && sealed);

    const callback = await ctx.app.request(`/api/auth/callback?code=abc&state=${encodeURIComponent(state)}`, {
      headers: { cookie: `${STATE_COOKIE}=${sealed}` },
    });
    assert.equal(callback.status, 302);
    assert.equal(new URL(callback.headers.get("location") ?? "", "http://localhost").pathname, "/");
    const session = cookiePair(callback, SESSION_COOKIE);
    assert.ok(session);
    const me = await ctx.app.request("/api/auth/me", { headers: { cookie: `${SESSION_COOKIE}=${session}` } });
    const profile = await me.json() as { authenticated: boolean; discord_id: string; is_officer: boolean; username: string };
    assert.equal(profile.authenticated, true);
    assert.equal(profile.discord_id, "42");
    assert.equal(profile.username, "raidlead");
    assert.equal(profile.is_officer, true);

    const loggedOut = await ctx.app.request("/api/auth/logout", { method: "POST" });
    const cleared = loggedOut.headers.getSetCookie().join("\n");
    assert.match(cleared, new RegExp(`${SESSION_COOKIE}=;`));
    assert.match(cleared, /HttpOnly/);
    assert.match(cleared, /Secure/);
    assert.match(cleared, /SameSite=Lax/);
  } finally {
    ctx.close();
  }
});

test("guild non-members do not get a session", async () => {
  const env: EnvSource = { ...TEST_ENV, DISCORD_GUILD_ID: "guild-1" };
  const ctx = await sqliteApp(env, discordFetch({ memberStatus: 404 }));
  try {
    const start = await ctx.app.request("/api/auth/login");
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
    const sealed = cookiePair(start, STATE_COOKIE);
    const callback = await ctx.app.request(`/api/auth/callback?code=abc&state=${encodeURIComponent(state ?? "")}`, {
      headers: { cookie: `${STATE_COOKIE}=${sealed}` },
    });
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get("location") ?? "", /auth_error=not_in_guild/);
    assert.equal(cookiePair(callback, SESSION_COOKIE), null);
    assert.equal(await ctx.repo.getUser("42"), null);
  } finally {
    ctx.close();
  }
});

test("tampered session cookies are ignored", async () => {
  const ctx = await sqliteApp();
  try {
    await ctx.repo.upsertUser({ discord_id: "player-a", username: "a", global_name: null, avatar: null, is_officer: false });
    const cookie = await sessionCookie("player-a");
    const tampered = cookie.slice(0, -4) + "abcd";
    const anon = await ctx.app.request("/api/auth/me");
    assert.equal(anon.status, 200);
    assert.deepEqual(await anon.json(), { authenticated: false });
    const me = await ctx.app.request("/api/auth/me", { headers: { cookie: tampered } });
    assert.equal(me.status, 401);
  } finally {
    ctx.close();
  }
});

"use strict";

import assert from "node:assert/strict";
import test from "node:test";

import { BlizzardClient, createLimiter, credentialsFromEnv } from "../src/blizzard.js";
import { isTokenCall, jsonResponse, scriptedFetch, tokenResponse } from "./helpers.js";

test("missing credentials fail before any request", () => {
  assert.throws(
    () => credentialsFromEnv({}),
    /BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET/,
  );
});

test("token is cached until it expires, and requests carry the forever namespace", async () => {
  let now = 1_700_000_000_000;
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    return jsonResponse(200, { ok: true, path: new URL(call.url).pathname });
  });
  const client = new BlizzardClient({
    region: "eu",
    clientId: "client-id",
    clientSecret: "client-secret",
    fetch: api.fetch,
    now: () => now,
    sleep: async () => {},
  });
  await client.get("/profile/wow/character/daxan-windfury");
  await client.get("/profile/wow/character/daxan-windfury");
  const tokenCalls = api.calls.filter(isTokenCall);
  assert.equal(tokenCalls.length, 1);
  const expectedBasic = `Basic ${Buffer.from("client-id:client-secret").toString("base64")}`;
  assert.equal(tokenCalls[0].options.headers.Authorization, expectedBasic);
  assert.equal(tokenCalls[0].options.body, "grant_type=client_credentials");
  const profileCalls = api.calls.filter((call) => !isTokenCall(call));
  assert.equal(profileCalls.length, 2);
  const url = new URL(profileCalls[0].url);
  assert.equal(url.host, "eu.api.blizzard.com");
  assert.equal(url.searchParams.get("namespace"), "profile-forever-eu");
  assert.equal(url.searchParams.get("locale"), "en_GB");
  assert.equal(profileCalls[0].options.headers.Authorization, "Bearer test-token-value");

  now += 120_000;
  await client.get("/data/wow/guild/legends-of-azeroth/roster");
  assert.equal(api.calls.filter(isTokenCall).length, 2);
});

test("429 and 503 responses retry with backoff", async () => {
  let now = 1_000;
  const sleeps = [];
  let hits = 0;
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    hits += 1;
    if (hits === 1) return jsonResponse(429, { detail: "slow down" }, { "retry-after": "0" });
    if (hits === 2) return jsonResponse(503, { detail: "unavailable" });
    return jsonResponse(200, { name: "Daxan" });
  });
  const client = new BlizzardClient({
    region: "us",
    clientId: "id",
    clientSecret: "secret",
    fetch: api.fetch,
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
    maxRetries: 4,
  });
  const result = await client.get("/profile/wow/character/daxan-windfury");
  assert.equal(result.status, 200);
  assert.equal(result.json.name, "Daxan");
  assert.equal(hits, 3);
  assert.equal(sleeps[0], 0);
  assert.ok(sleeps[1] >= 500);
});

test("404 is returned instead of thrown", async () => {
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    return jsonResponse(404, { code: 404, detail: "Not Found" });
  });
  const client = new BlizzardClient({
    region: "us",
    clientId: "id",
    clientSecret: "secret",
    fetch: api.fetch,
    sleep: async () => {},
  });
  const result = await client.get("/profile/wow/character/epira-wobbletotem");
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
});

test("concurrency limiter stays at the cap", async () => {
  let active = 0;
  let max = 0;
  const limit = createLimiter(2);
  const jobs = Array.from({ length: 5 }, () =>
    limit(async () => {
      active += 1;
      max = Math.max(max, active);
      await new Promise((resolve) => setTimeout(resolve, 30));
      active -= 1;
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(active, 2);
  assert.equal(max, 2);
  await Promise.all(jobs);
  assert.equal(active, 0);
  assert.equal(max, 2);
});

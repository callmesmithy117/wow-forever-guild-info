"use strict";

import { assertRegion, defaultLocale } from "./slug.js";

const TOKEN_URL = "https://oauth.battle.net/token";
const USER_AGENT = "wow-forever-armory-sync/0.1";
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

export class BlizzardError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "BlizzardError";
    this.status = options.status ?? null;
    this.path = options.path ?? null;
  }
}

export function credentialsFromEnv(env = process.env) {
  const clientId = String(env.BLIZZARD_CLIENT_ID || "").trim();
  const clientSecret = String(env.BLIZZARD_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    throw new BlizzardError(
      "Missing Blizzard API credentials. Set BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET in this shell session, then run the command again. The tool does not read a .env file. Create a client at https://develop.battle.net/access/clients — see tools/armory-sync/README.md.",
    );
  }
  return { clientId, clientSecret };
}

export function createLimiter(limit) {
  const size = Math.max(1, limit);
  let active = 0;
  const waiting = [];
  const pump = () => {
    while (active < size && waiting.length) {
      active += 1;
      const job = waiting.shift();
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          active -= 1;
          pump();
        });
    }
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      waiting.push({ fn, resolve, reject });
      pump();
    });
}

function retryDelayMs(attempt) {
  const base = 500 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 150);
  return Math.min(base + jitter, 30000);
}

function retryAfterMs(header, now) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const when = Date.parse(header);
  if (Number.isFinite(when)) return Math.max(0, when - now);
  return null;
}

async function drain(response) {
  if (!response || typeof response.text !== "function") return;
  try {
    await response.text();
  } catch {
    // The status line is enough to decide on a retry.
  }
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

function errorDetail(body) {
  if (!body || typeof body !== "object") return "";
  return body.detail || body.error_description || body.error || "";
}

export class BlizzardClient {
  constructor(options) {
    const region = assertRegion(options.region || "us");
    this.region = region;
    this.locale = options.locale || defaultLocale(region);
    this.clientId = options.clientId;
    this.clientSecret = options.clientSecret;
    this.fetch = options.fetch || globalThis.fetch;
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now || (() => Date.now());
    this.maxRetries = options.maxRetries ?? 4;
    this.limiter = createLimiter(options.concurrency ?? 4);
    this.cachedToken = null;
    this.tokenFlight = null;
    this.pauseUntil = 0;
    if (typeof this.fetch !== "function") {
      throw new BlizzardError("No fetch implementation is available.");
    }
  }

  namespace(kind) {
    return `${kind}-forever-${this.region}`;
  }

  host() {
    return `https://${this.region}.api.blizzard.com`;
  }

  async getToken() {
    const now = this.now();
    if (this.cachedToken && this.cachedToken.expiresAt > now) {
      return this.cachedToken.accessToken;
    }
    if (!this.tokenFlight) {
      this.tokenFlight = this.requestToken(now).finally(() => {
        this.tokenFlight = null;
      });
    }
    return this.tokenFlight;
  }

  async requestToken(now) {
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
    const response = await this.fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      body: "grant_type=client_credentials",
    });
    const body = await readJson(response);
    if (!response.ok || !body?.access_token) {
      const detail = errorDetail(body);
      const hint =
        response.status === 401 || response.status === 403
          ? " Battle.net rejected the client id or secret."
          : "";
      throw new BlizzardError(
        `Blizzard token request failed (${response.status}).${hint}${detail ? ` ${detail}` : ""}`,
        { status: response.status, path: TOKEN_URL },
      );
    }
    const expiresIn = Number(body.expires_in);
    const lifetimeMs = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 60 * 60 * 1000;
    const skew = Math.min(60_000, Math.floor(lifetimeMs / 10));
    this.cachedToken = {
      accessToken: body.access_token,
      expiresAt: now + lifetimeMs - skew,
    };
    return this.cachedToken.accessToken;
  }

  async get(path, namespaceKind = "profile") {
    let attempt = 0;
    let refreshed = false;
    for (;;) {
      const waitForPause = this.pauseUntil - this.now();
      if (waitForPause > 0) await this.sleep(waitForPause);
      const response = await this.limiter(() => this.send(path, namespaceKind));
      if (response.status === 401 && !refreshed) {
        await drain(response);
        this.cachedToken = null;
        refreshed = true;
        continue;
      }
      if (RETRY_STATUSES.has(response.status) && attempt < this.maxRetries) {
        const header = response.headers?.get?.("retry-after");
        const delay = retryAfterMs(header, this.now()) ?? retryDelayMs(attempt);
        this.pauseUntil = Math.max(this.pauseUntil, this.now() + delay);
        await drain(response);
        await this.sleep(delay);
        attempt += 1;
        continue;
      }
      const body = await readJson(response);
      if (response.status === 404) {
        return { ok: false, status: 404, json: body, path };
      }
      if (!response.ok) {
        const detail = errorDetail(body);
        throw new BlizzardError(
          `Blizzard API ${response.status} for ${path}${detail ? `: ${detail}` : ""}`,
          { status: response.status, path },
        );
      }
      return { ok: true, status: response.status, json: body, path };
    }
  }

  async send(path, namespaceKind) {
    const token = await this.getToken();
    const url = new URL(path, this.host());
    if (!url.searchParams.has("namespace")) {
      url.searchParams.set("namespace", this.namespace(namespaceKind));
    }
    if (!url.searchParams.has("locale")) {
      url.searchParams.set("locale", this.locale);
    }
    return this.fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
    });
  }
}

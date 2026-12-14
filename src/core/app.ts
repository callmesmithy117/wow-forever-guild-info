import { Hono } from "hono";
import type { Context } from "hono";
import {
  completeDiscordLogin,
  discordAuthorizeUrl,
  readDiscordConfig,
  type EnvSource,
} from "../auth/discord.js";
import {
  clearCookie,
  openState,
  randomToken,
  readCookie,
  readSession,
  sanitizeReturnPath,
  sealState,
  serializeCookie,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSession,
  STATE_COOKIE,
  STATE_TTL_SECONDS,
  safeEqual,
} from "../auth/session.js";
import { timeZoneByCode } from "./classes.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  NotInGuildError,
  OAuthError,
  UnauthorizedError,
  ValidationError,
} from "./errors.js";
import { raidSlotsForCode } from "./schedule.js";
import { metaPayload, validateBannerTitle, validateRaider } from "./validate.js";
import type { OwnedRaider, RosterRepository, UserRecord } from "../db/types.js";

export interface AppDeps {
  repo: RosterRepository;
  env: EnvSource;
  fetch?: typeof fetch;
  now?: () => Date;
}

const DEFAULT_BANNER = "WoW: Forever";

function applySecurity(c: Context): void {
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Frame-Options", "DENY");
  c.header("Cache-Control", "no-store");
}

function avatarUrl(user: UserRecord): string | null {
  if (!user.avatar) return null;
  return `https://cdn.discordapp.com/avatars/${user.discord_id}/${user.avatar}.png`;
}

export function createApp(deps: AppDeps): Hono {
  const repo = deps.repo;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? (() => new Date());
  const app = new Hono();

  app.use("*", async (c, next) => {
    await next();
    applySecurity(c);
  });

  app.onError((error, c) => {
    applySecurity(c);
    if (error instanceof ValidationError) return c.json({ error: "Validation failed", fields: error.fields }, 400);
    if (error instanceof UnauthorizedError) return c.json({ error: "Unauthorized" }, 401);
    if (error instanceof ForbiddenError) return c.json({ error: "Forbidden" }, 403);
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof ConflictError) return c.json({ error: error.message }, 409);
    console.error(error instanceof Error ? error.name : "Error");
    return c.json({ error: "Internal error" }, 500);
  });

  app.notFound((c) => {
    applySecurity(c);
    return c.json({ error: "Not found" }, 404);
  });

  function seconds(): number {
    return Math.floor(now().getTime() / 1000);
  }

  async function currentUser(c: Context): Promise<UserRecord | null> {
    const config = readDiscordConfig(deps.env);
    if (!config.ok) return null;
    const token = readCookie(c.req.header("cookie") ?? null, SESSION_COOKIE);
    if (!token) return null;
    const discordId = await readSession(config.config.sessionSecret, token, seconds());
    if (!discordId) return null;
    return repo.getUser(discordId);
  }

  async function requireUser(c: Context): Promise<UserRecord> {
    const user = await currentUser(c);
    if (!user) throw new UnauthorizedError();
    return user;
  }

  function requireOfficer(user: UserRecord): void {
    if (!user.is_officer) throw new ForbiddenError();
  }

  function assertCanManage(user: UserRecord, raider: OwnedRaider): void {
    if (user.is_officer || user.discord_id === raider.owner_discord_id) return;
    throw new ForbiddenError();
  }

  async function readJson(c: Context): Promise<unknown> {
    const length = Number(c.req.header("content-length") || "0");
    if (Number.isFinite(length) && length > 100_000) throw new ValidationError({ body: "Request body is too large." });
    try {
      return await c.req.json();
    } catch {
      throw new ValidationError({ body: "Expected JSON." });
    }
  }

  async function bannerTitle(): Promise<string> {
    return (await repo.getSetting("banner_title")) ?? DEFAULT_BANNER;
  }

  function redirectWith(c: Context, location: string, cookies: string[]): Response {
    for (const cookie of cookies) c.header("Set-Cookie", cookie, { append: true });
    return c.redirect(location, 302);
  }

  app.get("/api/health", async (c) => {
    await repo.getSetting("banner_title");
    return c.json({ ok: true });
  });

  app.get("/api/meta", async (c) => c.json(metaPayload(await bannerTitle())));

  app.get("/api/schedule/slots", (c) => {
    const code = c.req.query("time_zone") ?? "MT";
    const zone = timeZoneByCode(code);
    if (!zone) return c.json({ error: "Unknown time zone." }, 400);
    return c.json({
      time_zone: zone.code,
      label: zone.label,
      raid_time_zone: "America/Denver",
      slots: raidSlotsForCode(zone.code, now()),
    });
  });

  app.get("/api/settings/banner", async (c) => c.json({ banner_title: await bannerTitle() }));

  app.put("/api/settings/banner", async (c) => {
    const user = await requireUser(c);
    requireOfficer(user);
    const body = await readJson(c);
    const record = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const title = validateBannerTitle(record.banner_title);
    await repo.setSetting("banner_title", title, user.discord_id, now());
    return c.json({ banner_title: title });
  });

  app.get("/api/roster", async (c) => {
    const raiders = await repo.listPublicRaiders();
    return c.json({ banner_title: await bannerTitle(), raiders });
  });

  app.get("/api/admin/roster", async (c) => {
    const user = await requireUser(c);
    requireOfficer(user);
    const raiders = await repo.listAdminRaiders();
    return c.json({ banner_title: await bannerTitle(), raiders });
  });

  app.get("/api/auth/login", async (c) => {
    const config = readDiscordConfig(deps.env);
    if (!config.ok) return c.redirect(`/?auth_error=not_configured`, 302);
    const state = randomToken();
    const returnTo = sanitizeReturnPath(c.req.query("return"));
    const sealed = await sealState(config.config.sessionSecret, {
      state,
      exp: seconds() + STATE_TTL_SECONDS,
      returnTo,
    });
    return redirectWith(c, discordAuthorizeUrl(config.config, state), [
      serializeCookie(STATE_COOKIE, sealed, STATE_TTL_SECONDS),
    ]);
  });

  app.get("/api/auth/callback", async (c) => {
    const config = readDiscordConfig(deps.env);
    const fail = (code: string, returnTo = "/") => {
      const target = sanitizeReturnPath(returnTo);
      const joiner = target.includes("?") ? "&" : "?";
      return redirectWith(c, `${target}${joiner}auth_error=${code}`, [clearCookie(STATE_COOKIE)]);
    };
    if (!config.ok) return fail("not_configured");
    if (c.req.query("error")) return fail("denied");
    const code = c.req.query("code");
    const state = c.req.query("state");
    const sealed = readCookie(c.req.header("cookie") ?? null, STATE_COOKIE);
    if (!code || !state || !sealed) return fail("state");
    const envelope = await openState(config.config.sessionSecret, sealed, seconds());
    if (!envelope || !safeEqual(envelope.state, state)) return fail("state");
    try {
      const profile = await completeDiscordLogin(config.config, code, fetchImpl);
      const user = await repo.upsertUser({
        discord_id: profile.discordId,
        username: profile.username,
        global_name: profile.globalName,
        avatar: profile.avatar,
        is_officer: profile.isOfficer,
      }, now());
      const session = await signSession(config.config.sessionSecret, user.discord_id, seconds());
      return redirectWith(c, envelope.returnTo, [
        clearCookie(STATE_COOKIE),
        serializeCookie(SESSION_COOKIE, session, SESSION_TTL_SECONDS),
      ]);
    } catch (error) {
      if (error instanceof NotInGuildError) return fail("not_in_guild", envelope.returnTo);
      if (error instanceof OAuthError) return fail("oauth_failed", envelope.returnTo);
      console.error("Discord login failed");
      return fail("oauth_failed", envelope.returnTo);
    }
  });

  app.post("/api/auth/logout", (c) => {
    c.header("Set-Cookie", clearCookie(SESSION_COOKIE), { append: true });
    c.header("Set-Cookie", clearCookie(STATE_COOKIE), { append: true });
    return c.json({ ok: true });
  });

  app.get("/api/auth/me", async (c) => {
    const token = readCookie(c.req.header("cookie") ?? null, SESSION_COOKIE);
    if (!token) return c.json({ authenticated: false });
    const user = await currentUser(c);
    if (!user) throw new UnauthorizedError();
    return c.json({
      authenticated: true,
      discord_id: user.discord_id,
      username: user.username,
      global_name: user.global_name,
      avatar_url: avatarUrl(user),
      is_officer: user.is_officer,
    });
  });

  app.get("/api/raiders/mine", async (c) => {
    const user = await requireUser(c);
    const raiders = await repo.listRaidersByOwner(user.discord_id);
    return c.json({ raiders });
  });

  app.post("/api/raiders", async (c) => {
    const user = await requireUser(c);
    const input = validateRaider(await readJson(c));
    const raider = await repo.createRaider(user.discord_id, input, now());
    return c.json(raider, 201);
  });

  app.get("/api/raiders/:id{[0-9]+}", async (c) => {
    const user = await requireUser(c);
    const raider = await repo.getRaider(Number(c.req.param("id")));
    if (!raider) throw new NotFoundError("Raider not found");
    assertCanManage(user, raider);
    return c.json(raider);
  });

  app.put("/api/raiders/:id{[0-9]+}", async (c) => {
    const user = await requireUser(c);
    const id = Number(c.req.param("id"));
    const existing = await repo.getRaider(id);
    if (!existing) throw new NotFoundError("Raider not found");
    assertCanManage(user, existing);
    const input = validateRaider(await readJson(c));
    const raider = await repo.updateRaider(id, input, now());
    return c.json(raider);
  });

  app.delete("/api/raiders/:id{[0-9]+}", async (c) => {
    const user = await requireUser(c);
    const id = Number(c.req.param("id"));
    const existing = await repo.getRaider(id);
    if (!existing) throw new NotFoundError("Raider not found");
    assertCanManage(user, existing);
    await repo.deleteRaider(id);
    return c.body(null, 204);
  });

  return app;
}

import { NotInGuildError, OAuthError } from "../core/errors.js";

export interface DiscordConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  sessionSecret: string;
  guildId: string | null;
  officerRoleIds: string[];
}

export interface EnvSource {
  DISCORD_CLIENT_ID?: string | undefined;
  DISCORD_CLIENT_SECRET?: string | undefined;
  DISCORD_REDIRECT_URI?: string | undefined;
  SESSION_SECRET?: string | undefined;
  DISCORD_GUILD_ID?: string | undefined;
  DISCORD_OFFICER_ROLE_IDS?: string | undefined;
}

export type ConfigResult = { ok: true; config: DiscordConfig } | { ok: false; error: string };

export interface DiscordProfile {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  /** Null when officer role ids are not configured, so a manual flag is preserved. */
  isOfficer: boolean | null;
}

export function readDiscordConfig(env: EnvSource): ConfigResult {
  const clientId = env.DISCORD_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.DISCORD_CLIENT_SECRET?.trim() ?? "";
  const redirectUri = env.DISCORD_REDIRECT_URI?.trim() ?? "";
  const sessionSecret = env.SESSION_SECRET?.trim() ?? "";
  const guildId = env.DISCORD_GUILD_ID?.trim() || null;
  const officerRoleIds = (env.DISCORD_OFFICER_ROLE_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  if (!clientId || !clientSecret || !redirectUri || sessionSecret.length < 16) {
    return { ok: false, error: "Discord OAuth is not configured." };
  }
  if (officerRoleIds.length && !guildId) {
    return { ok: false, error: "DISCORD_GUILD_ID is required when DISCORD_OFFICER_ROLE_IDS is set." };
  }
  return { ok: true, config: { clientId, clientSecret, redirectUri, sessionSecret, guildId, officerRoleIds } };
}

export function discordAuthorizeUrl(config: DiscordConfig, state: string): string {
  const url = new URL("https://discord.com/api/oauth2/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.guildId ? "identify guilds.members.read" : "identify");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

export async function completeDiscordLogin(config: DiscordConfig, code: string, fetchImpl: typeof fetch): Promise<DiscordProfile> {
  const token = await exchangeCode(config, code, fetchImpl);
  const user = await discordJson(fetchImpl, "https://discord.com/api/users/@me", token);
  const discordId = typeof user.id === "string" ? user.id : "";
  const username = typeof user.username === "string" ? user.username : "";
  if (!discordId || !username) throw new OAuthError("Discord did not return a user.");
  let isOfficer: boolean | null = null;
  if (config.guildId) {
    const memberResponse = await fetchImpl(`https://discord.com/api/users/@me/guilds/${encodeURIComponent(config.guildId)}/member`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (memberResponse.status === 404) throw new NotInGuildError();
    if (!memberResponse.ok) throw new OAuthError("Discord guild membership could not be verified.");
    const member = await memberResponse.json() as { roles?: unknown };
    const roles = Array.isArray(member.roles) ? member.roles.filter((role): role is string => typeof role === "string") : [];
    if (config.officerRoleIds.length) {
      isOfficer = roles.some((role) => config.officerRoleIds.includes(role));
    }
  }
  return {
    discordId,
    username,
    globalName: typeof user.global_name === "string" ? user.global_name : null,
    avatar: typeof user.avatar === "string" ? user.avatar : null,
    isOfficer,
  };
}

async function exchangeCode(config: DiscordConfig, code: string, fetchImpl: typeof fetch): Promise<string> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });
  const response = await fetchImpl("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  if (!response.ok) throw new OAuthError("Discord token exchange failed.");
  const payload = await response.json() as { access_token?: unknown };
  if (typeof payload.access_token !== "string" || !payload.access_token) throw new OAuthError("Discord token exchange failed.");
  return payload.access_token;
}

async function discordJson(fetchImpl: typeof fetch, url: string, token: string): Promise<Record<string, unknown>> {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!response.ok) throw new OAuthError("Discord user lookup failed.");
  const payload = await response.json();
  if (!payload || typeof payload !== "object") throw new OAuthError("Discord user lookup failed.");
  return payload as Record<string, unknown>;
}

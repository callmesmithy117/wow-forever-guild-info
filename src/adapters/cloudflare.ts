import { createApp } from "../core/app.js";
import { createD1Repository, type D1Database } from "../db/d1.js";

/**
 * Cloudflare Workers entry. PARALLEL DEVELOPMENT ONLY.
 * Do not deploy this worker. `main` remains the live GitHub Pages site.
 * Apply schema with `wrangler d1 migrations apply` — this module does not migrate on request.
 */
export interface CloudflareEnv {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  DISCORD_REDIRECT_URI?: string;
  SESSION_SECRET?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_OFFICER_ROLE_IDS?: string;
}

const worker = {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const app = createApp({
        repo: createD1Repository(env.DB),
        env: {
          DISCORD_CLIENT_ID: env.DISCORD_CLIENT_ID,
          DISCORD_CLIENT_SECRET: env.DISCORD_CLIENT_SECRET,
          DISCORD_REDIRECT_URI: env.DISCORD_REDIRECT_URI,
          SESSION_SECRET: env.SESSION_SECRET,
          DISCORD_GUILD_ID: env.DISCORD_GUILD_ID,
          DISCORD_OFFICER_ROLE_IDS: env.DISCORD_OFFICER_ROLE_IDS,
        },
      });
      return app.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;

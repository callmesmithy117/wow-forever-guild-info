import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Hono } from "hono";
import { signSession } from "../src/auth/session.js";
import { createApp, type AppDeps } from "../src/core/app.js";
import type { EnvSource } from "../src/auth/discord.js";
import { createD1Repository, type D1Database, type D1PreparedStatement } from "../src/db/d1.js";
import { openSqlite, type SqliteHandle } from "../src/db/sqlite.js";
import type { RosterRepository } from "../src/db/types.js";
import type { RaiderInput } from "../src/core/validate.js";
import { SESSION_COOKIE } from "../src/auth/session.js";

export const FIXED = new Date("2026-01-15T18:00:00.000Z");
export const SECRET = "test-session-secret-32chars-min";

export const TEST_ENV: EnvSource = {
  DISCORD_CLIENT_ID: "1234567890",
  DISCORD_CLIENT_SECRET: "not-a-real-client-secret",
  DISCORD_REDIRECT_URI: "http://localhost:8787/api/auth/callback",
  SESSION_SECRET: SECRET,
};

export function migrationSql(): string {
  return readFileSync(fileURLToPath(new URL("../migrations/0001_init.sql", import.meta.url)), "utf8");
}

export function raiderInput(overrides: Partial<RaiderInput> = {}): RaiderInput {
  const availability = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    day_of_week: day,
    status: (day < 5 ? "Yes" : "No") as "Yes" | "No",
    start_min: day < 5 ? 18 * 60 : null,
    end_min: day < 5 ? 23 * 60 : null,
  }));
  return {
    character_name: "Aelira Moon",
    class_name: "Hunter",
    primary_role: "Ranged DPS",
    preferred_spec: "Beast Mastery",
    off_spec: "Survival",
    spec_notes: null,
    level: 60,
    time_zone: "MT",
    notes: null,
    availability,
    ...overrides,
  };
}

export async function sessionCookie(discordId: string): Promise<string> {
  const token = await signSession(SECRET, discordId, Math.floor(FIXED.getTime() / 1000));
  return `${SESSION_COOKIE}=${token}`;
}

export interface TestApp {
  app: Hono;
  repo: RosterRepository;
  close(): void;
}

export async function sqliteApp(env: EnvSource = TEST_ENV, fetchImpl?: typeof fetch): Promise<TestApp & { handle: SqliteHandle }> {
  const handle = openSqlite(":memory:");
  await handle.migrate();
  const app = createApp({ repo: handle.repo, env, now: () => FIXED, fetch: fetchImpl });
  return { app, repo: handle.repo, handle, close: () => handle.close() };
}

export function createD1Shim(db: DatabaseSync): D1Database {
  return {
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
    prepare(sql: string): D1PreparedStatement {
      const state = { params: [] as unknown[] };
      const statement: D1PreparedStatement = {
        bind(...values: unknown[]) {
          state.params = values.map((value) => (value === undefined ? null : value));
          return statement;
        },
        async first<T>() {
          const row = db.prepare(sql).get(...(state.params as never[]));
          return (row as T | undefined) ?? null;
        },
        async all<T>() {
          const results = db.prepare(sql).all(...(state.params as never[]));
          return { results: results as T[] };
        },
        async run() {
          const info = db.prepare(sql).run(...(state.params as never[]));
          return { meta: { last_row_id: Number(info.lastInsertRowid), changes: Number(info.changes) } };
        },
      };
      return statement;
    },
  };
}

export async function d1App(env: EnvSource = TEST_ENV): Promise<TestApp> {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const repo = createD1Repository(createD1Shim(db));
  await repo.migrate(migrationSql());
  const deps: AppDeps = { repo, env, now: () => FIXED };
  return { app: createApp(deps), repo, close: () => db.close() };
}

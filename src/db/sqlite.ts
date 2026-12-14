import { mkdirSync } from "node:fs";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Executor, SqlValue } from "./executor.js";
import { createRosterRepository } from "./repository.js";
import type { RosterRepository } from "./types.js";

class UnlockedSqlite implements Executor {
  constructor(private readonly db: DatabaseSync) {}

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...params) as T[];
  }

  async get<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    const row = this.db.prepare(sql).get(...params);
    return (row as T | undefined) ?? null;
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
    const info = this.db.prepare(sql).run(...params);
    return { changes: Number(info.changes) };
  }

  async transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

class SqliteExecutor implements Executor {
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly db: DatabaseSync) {}

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn, fn);
    this.tail = run.then(() => undefined, () => undefined);
    return run;
  }

  exec(sql: string): Promise<void> {
    return this.enqueue(async () => {
      this.db.exec(sql);
    });
  }

  all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return this.enqueue(async () => this.db.prepare(sql).all(...params) as T[]);
  }

  get<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    return this.enqueue(async () => {
      const row = this.db.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    });
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
    return this.enqueue(async () => {
      const info = this.db.prepare(sql).run(...params);
      return { changes: Number(info.changes) };
    });
  }

  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      const tx = new UnlockedSqlite(this.db);
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const value = await fn(tx);
        this.db.exec("COMMIT");
        return value;
      } catch (error) {
        try {
          this.db.exec("ROLLBACK");
        } catch {
          /* already closed */
        }
        throw error;
      }
    });
  }
}

export interface SqliteHandle {
  repo: RosterRepository;
  migrate(): Promise<void>;
  close(): void;
}

export function migrationPath(): string {
  return fileURLToPath(new URL("../../migrations/0001_init.sql", import.meta.url));
}

export function openSqlite(filename: string): SqliteHandle {
  if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys = ON");
  if (filename !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 5000");
  }
  const repo = createRosterRepository(new SqliteExecutor(db));
  return {
    repo,
    async migrate() {
      await repo.migrate(readFileSync(migrationPath(), "utf8"));
    },
    close() {
      db.close();
    },
  };
}

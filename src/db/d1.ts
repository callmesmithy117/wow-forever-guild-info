import type { Executor, SqlValue } from "./executor.js";
import { createRosterRepository } from "./repository.js";
import type { RosterRepository } from "./types.js";

export interface D1RunResult {
  meta?: { last_row_id?: number; changes?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results?: T[] }>;
  run(): Promise<D1RunResult>;
}

/** Subset of Cloudflare's D1 binding used by this app. */
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
}

function normalize(params: readonly SqlValue[]): unknown[] {
  return params.map((value) => (typeof value === "bigint" ? Number(value) : value));
}

class D1Executor implements Executor {
  constructor(private readonly d1: D1Database) {}

  async exec(sql: string): Promise<void> {
    await this.d1.exec(sql);
  }

  private statement(sql: string, params: readonly SqlValue[] = []): D1PreparedStatement {
    const prepared = this.d1.prepare(sql);
    if (!params.length) return prepared;
    return prepared.bind(...normalize(params));
  }

  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    const result = await this.statement(sql, params).all<T>();
    return result.results ?? [];
  }

  async get<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    const row = await this.statement(sql, params).first<T>();
    return row ?? null;
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
    const result = await this.statement(sql, params).run();
    return { changes: Number(result.meta?.changes ?? 0) };
  }

  /**
   * D1 has no client-side BEGIN for arbitrary JavaScript. Statements run in order.
   * The Node sqlite adapter wraps the same repository calls in a real transaction.
   */
  async transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

export function createD1Repository(d1: D1Database): RosterRepository {
  return createRosterRepository(new D1Executor(d1));
}

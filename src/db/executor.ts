export type SqlValue = string | number | bigint | null;

export interface Executor {
  exec(sql: string): Promise<void>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  get<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T>;
}

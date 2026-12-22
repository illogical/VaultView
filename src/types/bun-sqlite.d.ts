/**
 * The subset of `bun:sqlite` the usage store uses (src/services/usage.service.ts).
 * Declared here instead of adding a Bun types package: the backend runs on Bun,
 * but tsc and vitest (Node) don't know the module. It is only ever imported
 * dynamically, so Node can still load the app.
 */
declare module "bun:sqlite" {
  type Binding = string | number | bigint | boolean | null;

  export interface Statement<Row> {
    all(...params: Binding[]): Row[];
    get(...params: Binding[]): Row | null;
    run(...params: Binding[]): { changes: number; lastInsertRowid: number | bigint };
  }

  export class Database {
    constructor(filename: string, options?: { create?: boolean; readonly?: boolean; strict?: boolean });
    exec(sql: string): void;
    query<Row = Record<string, unknown>>(sql: string): Statement<Row>;
    transaction<Args extends unknown[], R>(fn: (...args: Args) => R): (...args: Args) => R;
    close(): void;
  }
}

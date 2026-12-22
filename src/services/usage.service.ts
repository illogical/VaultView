import { mkdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Database } from "bun:sqlite";
import type { UsageKindT } from "../schemas/usage.schemas.js";

/**
 * How often Matt opens and edits each file, for the search palette's ranking
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md). Kept in
 * SQLite in VaultView's own data folder, never in the vault. Only the browser
 * UI records events: agent writes (PUT /api/vault/file, MCP) never count.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Use fades by half every 14 days, so old habits drop out without any trimming. */
export const USAGE_HALF_LIFE_MS = 14 * DAY_MS;
export const USAGE_WEIGHT: Record<UsageKindT, number> = { view: 1, edit: 3 };
/** A repeat of the same path and kind this soon after the last one is merged (reloads, double saves). */
export const USAGE_MERGE_MS = 5 * 60 * 1000;
/** The event log only feeds the 30-day count and the 5-week sparkline. */
export const EVENTS_KEEP_MS = 90 * DAY_MS;
export const SPARK_WEEKS = 5;

export const USAGE_DB_FILE = "usage.sqlite";

export class UsageUnavailableError extends Error {
  constructor(reason: string) {
    super(`Usage store unavailable: ${reason}`);
  }
}

export class DataDirInVaultError extends Error {
  constructor(dataDir: string) {
    super(`DATA_DIR must be outside the vault: ${dataDir}`);
  }
}

/** True when `child` is `parent` or inside it. */
export function isInsideDir(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  // On another drive (Windows) the result is absolute: not inside.
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`));
}

/** `score` (as of `at`) decayed to `now`. */
export function decayScore(score: number, at: number, now: number): number {
  return score * 2 ** (-Math.max(0, now - at) / USAGE_HALF_LIFE_MS);
}

export interface UsageFile {
  path: string;
  /** Decayed to the response's `now`. */
  score: number;
  views: number;
  edits: number;
  lastAt: number;
  count30d: number;
  /** Events per week for the last 5 weeks, oldest first. */
  weeks: number[];
}

export interface UsageList {
  now: number;
  files: UsageFile[];
}

export interface RecordResult {
  path: string;
  score: number;
  lastAt: number;
  merged: boolean;
}

interface UsageRow {
  path: string;
  score: number;
  score_at: number;
  views: number;
  edits: number;
  last_at: number;
}

export class UsageStore {
  private lastPrune = 0;

  constructor(private readonly db: Database) {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    db.exec(`CREATE TABLE IF NOT EXISTS usage (
      path TEXT PRIMARY KEY,
      score REAL NOT NULL,
      score_at INTEGER NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      edits INTEGER NOT NULL DEFAULT 0,
      last_at INTEGER NOT NULL
    )`);
    db.exec(`CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      path TEXT NOT NULL,
      kind TEXT NOT NULL,
      at INTEGER NOT NULL
    )`);
    db.exec("CREATE INDEX IF NOT EXISTS events_path_at ON events (path, at)");
    db.exec("CREATE INDEX IF NOT EXISTS events_at ON events (at)");
  }

  journalMode(): string {
    return String(this.db.query<{ journal_mode: string }>("PRAGMA journal_mode").get()?.journal_mode);
  }

  /** Drops events older than 90 days; runs at most once a day. Returns how many went. */
  prune(now: number, options: { force?: boolean } = {}): number {
    if (!options.force && now - this.lastPrune < DAY_MS) return 0;
    this.lastPrune = now;
    return this.db.query("DELETE FROM events WHERE at < ?").run(now - EVENTS_KEEP_MS).changes;
  }

  record(path: string, kind: UsageKindT, now: number): RecordResult {
    this.prune(now);
    return this.db.transaction((): RecordResult => {
      const row = this.db.query<UsageRow>("SELECT * FROM usage WHERE path = ?").get(path);
      const last = this.db
        .query<{ at: number }>("SELECT at FROM events WHERE path = ? AND kind = ? ORDER BY at DESC LIMIT 1")
        .get(path, kind);
      if (row && last && now - last.at < USAGE_MERGE_MS) {
        return { path, score: decayScore(row.score, row.score_at, now), lastAt: row.last_at, merged: true };
      }
      const score = (row ? decayScore(row.score, row.score_at, now) : 0) + USAGE_WEIGHT[kind];
      const views = (row?.views ?? 0) + (kind === "view" ? 1 : 0);
      const edits = (row?.edits ?? 0) + (kind === "edit" ? 1 : 0);
      this.db
        .query(
          `INSERT INTO usage (path, score, score_at, views, edits, last_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(path) DO UPDATE SET score = excluded.score, score_at = excluded.score_at,
             views = excluded.views, edits = excluded.edits, last_at = excluded.last_at`,
        )
        .run(path, score, now, views, edits, now);
      this.db.query("INSERT INTO events (path, kind, at) VALUES (?, ?, ?)").run(path, kind, now);
      return { path, score, lastAt: now, merged: false };
    })();
  }

  list(now: number): UsageList {
    const rows = this.db.query<UsageRow>("SELECT * FROM usage").all();
    const since = now - SPARK_WEEKS * 7 * DAY_MS;
    const events = this.db.query<{ path: string; at: number }>("SELECT path, at FROM events WHERE at >= ?").all(since);
    const byPath = new Map<string, number[]>();
    for (const e of events) {
      const list = byPath.get(e.path) ?? [];
      list.push(e.at);
      byPath.set(e.path, list);
    }
    const files = rows.map((r): UsageFile => {
      const ats = byPath.get(r.path) ?? [];
      const weeks = new Array<number>(SPARK_WEEKS).fill(0);
      let count30d = 0;
      for (const at of ats) {
        const age = now - at;
        if (age < 30 * DAY_MS) count30d++;
        const week = Math.floor(age / (7 * DAY_MS));
        if (week >= 0 && week < SPARK_WEEKS) weeks[SPARK_WEEKS - 1 - week]! += 1;
      }
      return {
        path: r.path,
        score: decayScore(r.score, r.score_at, now),
        views: r.views,
        edits: r.edits,
        lastAt: r.last_at,
        count30d,
        weeks,
      };
    });
    return { now, files };
  }

  /** Forgets one path, or everything when no path is given. Returns how many files were reset. */
  reset(path?: string): number {
    return this.db.transaction((): number => {
      if (path === undefined) {
        const n = this.db.query("DELETE FROM usage").run().changes;
        this.db.query("DELETE FROM events").run();
        return n;
      }
      const n = this.db.query("DELETE FROM usage WHERE path = ?").run(path).changes;
      this.db.query("DELETE FROM events WHERE path = ?").run(path);
      return n;
    })();
  }

  close(): void {
    this.db.close();
  }
}

let current: { dataDir: string; store: Promise<UsageStore> } | null = null;

/**
 * The store for `dataDir`, opened on first use. `bun:sqlite` is imported
 * here, lazily, so the app still loads under Node (vitest), where the usage
 * routes answer 503 instead.
 */
export function getUsageStore(dataDir: string, vaultRoot: string): Promise<UsageStore> {
  const dir = resolve(dataDir);
  if (current && current.dataDir === dir) return current.store;
  if (isInsideDir(dir, vaultRoot)) return Promise.reject(new DataDirInVaultError(dir));
  const previous = current;
  const store = (async () => {
    if (previous) (await previous.store.catch(() => null))?.close();
    let sqlite: typeof import("bun:sqlite");
    try {
      sqlite = await import("bun:sqlite");
    } catch {
      throw new UsageUnavailableError("the usage store needs Bun (bun:sqlite)");
    }
    mkdirSync(dir, { recursive: true });
    const db = new sqlite.Database(join(dir, USAGE_DB_FILE), { create: true });
    const opened = new UsageStore(db);
    opened.prune(Date.now(), { force: true });
    return opened;
  })();
  current = { dataDir: dir, store };
  store.catch(() => {
    if (current?.store === store) current = null;
  });
  return store;
}

/** Closes the open store (tests: Windows can't delete an open SQLite file). */
export async function closeUsageStore(): Promise<void> {
  const open = current;
  current = null;
  if (open) (await open.store.catch(() => null))?.close();
}

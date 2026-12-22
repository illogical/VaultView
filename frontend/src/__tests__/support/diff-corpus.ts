import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Loads the golden diff corpus that test/setup/diff-fixtures.ts generates from
 * real git (`bun run fixtures:diff`). Frontend tests can't run git, so they
 * read the committed results.
 */

const DIR = resolve(import.meta.dirname, "..", "..", "..", "..", "test", "fixtures", "diffs");

export interface DiffCorpusCase {
  name: string;
  file: string;
  mode: "working" | "staged";
  what: string;
  /** File text; null when that side doesn't exist (new or deleted file). */
  oldText: string | null;
  newText: string | null;
  /** `git diff` with context=full, as the viewer requests it. */
  full: string;
  /** `git diff` with git's default 3 lines of context. */
  partial: string;
}

interface IndexEntry {
  name: string;
  file: string;
  mode: "working" | "staged";
  what: string;
  old: string | null;
  new: string | null;
}

const read = (...parts: string[]) => readFileSync(join(DIR, ...parts), "utf8");

export function loadDiffCorpus(): DiffCorpusCase[] {
  const index = JSON.parse(read("cases.json")) as IndexEntry[];
  return index.map((e) => ({
    name: e.name,
    file: e.file,
    mode: e.mode,
    what: e.what,
    oldText: e.old === null ? null : read(e.name, e.old),
    newText: e.new === null ? null : read(e.name, e.new),
    full: read(e.name, "full.diff"),
    partial: read(e.name, "default.diff"),
  }));
}

export function corpusCase(name: string): DiffCorpusCase {
  const found = loadDiffCorpus().find((c) => c.name === name);
  if (!found) throw new Error(`No diff corpus case named ${name}`);
  return found;
}

/** A file's lines as the diff numbers them: a final newline doesn't start another line. */
export function fileLines(text: string | null): string[] {
  if (text === null || text === "") return [];
  const ls = text.split("\n");
  if (ls.at(-1) === "") ls.pop();
  return ls;
}

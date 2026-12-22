import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { getGitDiff } from "../../src/services/vault-git.service.js";
import { gitOut, isolateGlobalGitConfig, TEST_GIT_EMAIL, TEST_GIT_NAME } from "./create-test-vault.js";

/**
 * The diff viewer's golden corpus (docs/features/2026-12-22-diff-viewer-test-coverage.md).
 *
 * Each case is an old and a new version of one file. `generateDiffFixtures`
 * commits the old version in a scratch repo, puts the new one in place and
 * asks the real `getGitDiff` for the diff, so the committed `.diff` files carry
 * exactly the flags production uses. The frontend tests read the results from
 * `test/fixtures/diffs/<case>/` (they can't run git themselves).
 */
export interface DiffCase {
  name: string;
  /** Path of the file inside the scratch repo; it appears in the diff header. */
  file: string;
  /** Committed version; omitted for a new file. */
  old?: string;
  /** Working-tree (or staged) version; omitted for a deleted file. */
  new?: string;
  /** "staged" diffs HEAD→index (a new file only shows up once it's staged). Default "working". */
  mode?: "working" | "staged";
  what: string;
}

const lines = (...ls: string[]) => `${ls.join("\n")}\n`;

/** n numbered lines of filler prose, so edits land far apart. */
const prose = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `Paragraph line ${from + i}: the vault keeps notes in plain markdown.`);

const SCATTERED_OLD = prose(1, 60);
const SCATTERED_NEW = SCATTERED_OLD.map((l, i) =>
  i === 4 ? "Paragraph line 5: the vault keeps NOTES in plain markdown." : i === 29 ? "A brand new line 30." : l,
);
SCATTERED_NEW.splice(50, 1); // delete line 51
SCATTERED_NEW.push("Appended at the end.");

export const DIFF_CASES: DiffCase[] = [
  {
    name: "insert-above-edit",
    file: "note.md",
    what: "A new line inserted above a line that was also edited: one modified block of 2 old vs 3 new lines.",
    old: lines("# Title", "", "First paragraph.", "The quick brown fox jumps.", "Closing line."),
    new: lines("# Title", "", "An inserted sentence.", "First paragraph, revised.", "The quick brown fox jumps.", "Closing line."),
  },
  {
    name: "delete-and-edit",
    file: "note.md",
    what: "Two lines deleted next to an edited one: a modified block with filler on the right.",
    old: lines("keep 1", "drop me", "and me", "edit this line please", "keep 2"),
    new: lines("keep 1", "edit that line please", "keep 2"),
  },
  {
    name: "move-paragraph",
    file: "note.md",
    what: "A paragraph moved from the bottom to the top: a deletion and an insertion far apart.",
    old: lines("## A", "alpha text", "", "## B", "beta text", "", "## C", "gamma text", "", "## D", "delta text"),
    new: lines("## D", "delta text", "", "## A", "alpha text", "", "## B", "beta text", "", "## C", "gamma text"),
  },
  {
    name: "scattered-edits",
    file: "note.md",
    what: "Edits at lines 5, 30, 51 and an append in a 60-line file: several blocks, gaps in default.diff.",
    old: lines(...SCATTERED_OLD),
    new: lines(...SCATTERED_NEW),
  },
  {
    name: "whitespace-only",
    file: "note.md",
    what: "Indentation and trailing-space changes only.",
    old: lines("- item", "  - nested", "end"),
    new: lines("- item", "    - nested", "end  "),
  },
  {
    name: "newline-added-at-eof",
    file: "note.md",
    what: "The old file has no final newline; the new one does (\\ No newline marker on the old side).",
    old: "first\nlast",
    new: "first\nlast\n",
  },
  {
    name: "newline-removed-at-eof",
    file: "note.md",
    what: "The new file loses its final newline and gains a line (\\ No newline marker on the new side).",
    old: "first\nlast\n",
    new: "first\nlast\nextra",
  },
  {
    name: "new-file",
    file: "note.md",
    mode: "staged",
    what: "A staged new file: the old side is empty (@@ -0,0 …).",
    new: lines("# New note", "", "Body."),
  },
  {
    name: "deleted-file",
    file: "note.md",
    what: "A deleted file: the new side is empty (… +0,0 @@).",
    old: lines("# Old note", "", "Body.", "More."),
  },
  {
    name: "empty-to-content",
    file: "note.md",
    what: "A committed empty file gets content.",
    old: "",
    new: lines("now", "has", "lines"),
  },
  {
    name: "content-to-empty",
    file: "note.md",
    what: "A file is emptied but kept.",
    old: lines("had", "some", "lines"),
    new: "",
  },
  {
    name: "frontmatter-and-table",
    file: "note.md",
    what: "A frontmatter field change and a markdown table row edit.",
    old: lines(
      "---",
      "title: Weekly",
      "status: draft",
      "tags: [a, b]",
      "---",
      "",
      "| Day | Task | Done |",
      "| --- | ---- | ---- |",
      "| Mon | Plan | no   |",
      "| Tue | Ship | no   |",
    ),
    new: lines(
      "---",
      "title: Weekly",
      "status: published",
      "tags: [a, b, c]",
      "---",
      "",
      "| Day | Task | Done |",
      "| --- | ---- | ---- |",
      "| Mon | Plan | yes  |",
      "| Tue | Ship | no   |",
      "| Wed | Rest | -    |",
    ),
  },
  {
    name: "unicode-and-tabs",
    file: "note.md",
    what: "CJK, emoji with ZWJ, combining marks and tabs, edited mid-line.",
    old: lines("naïve café — 日本語のテキスト", "👩‍💻 writes code", "é composed", "\tkey:\tvalue"),
    new: lines("naïve café — 日本語の文章", "👩‍💻 reviews code", "é composed", "\tkey:\tnew value"),
  },
  {
    name: "diff-syntax-lookalikes",
    file: "note.md",
    what: "Content lines that look like diff syntax (+, -, @@, diff --git, ---, +++, backslash) as context, removed and added.",
    old: lines(
      "```diff",
      "diff --git a/x b/x",
      "--- a/x",
      "+++ b/x",
      "@@ -1 +1 @@",
      "-old",
      "+new",
      "\\ No newline at end of file",
      "```",
    ),
    new: lines(
      "```diff",
      "diff --git a/y b/y",
      "--- a/y",
      "+++ b/y",
      "@@ -1 +1 @@",
      "-old",
      "+newer",
      "\\ No newline at end of file",
      "```",
    ),
  },
  {
    name: "long-line",
    file: "note.md",
    what: "A ~2,000-character line with one word changed in the middle.",
    old: lines("short", `${"word ".repeat(200)}MIDDLE ${"word ".repeat(200)}`.trimEnd(), "short"),
    new: lines("short", `${"word ".repeat(200)}CENTER ${"word ".repeat(200)}`.trimEnd(), "short"),
  },
  {
    name: "code-ts-refactor",
    file: "tool.ts",
    what: "A TypeScript function renamed and a helper extracted.",
    old: lines(
      'import { readFileSync } from "node:fs";',
      "",
      "export function loadConfig(path: string) {",
      '  const raw = readFileSync(path, "utf8");',
      "  const parsed = JSON.parse(raw);",
      "  if (!parsed.name) throw new Error(\"name missing\");",
      "  return parsed;",
      "}",
    ),
    new: lines(
      'import { readFileSync } from "node:fs";',
      "",
      "function requireName(value: { name?: string }) {",
      '  if (!value.name) throw new Error("name missing");',
      "}",
      "",
      "export function readConfig(path: string) {",
      '  const raw = readFileSync(path, "utf8");',
      "  const parsed = JSON.parse(raw);",
      "  requireName(parsed);",
      "  return parsed;",
      "}",
    ),
  },
  {
    name: "code-json-edit",
    file: "settings.json",
    what: "A JSON value change, a key added and one removed.",
    old: lines("{", '  "name": "vault",', '  "port": 4000,', '  "debug": true,', '  "tags": ["a", "b"]', "}"),
    new: lines("{", '  "name": "vault",', '  "port": 17114,', '  "tags": ["a", "b"],', '  "theme": "cobalt2"', "}"),
  },
];

/** What generateDiffFixtures writes for one case, keyed by file name inside the case folder. */
export type CaseFiles = Record<string, string>;

/** File names a case folder holds: old.<ext>, new.<ext>, full.diff, default.diff. */
export function caseFileNames(c: DiffCase): { old: string; new: string } {
  const ext = extname(c.file) || ".txt";
  return { old: `old${ext}`, new: `new${ext}` };
}

async function diffCase(c: DiffCase): Promise<CaseFiles> {
  const repo = mkdtempSync(join(tmpdir(), "vaultview-diff-fixture-"));
  try {
    gitOut(repo, ["init", "-q"]);
    gitOut(repo, ["config", "core.autocrlf", "false"]);
    gitOut(repo, ["config", "commit.gpgsign", "false"]);
    gitOut(repo, ["config", "user.name", TEST_GIT_NAME]);
    gitOut(repo, ["config", "user.email", TEST_GIT_EMAIL]);
    // A placeholder keeps HEAD valid when the case has no old version.
    writeFileSync(join(repo, ".keep"), "", "utf8");
    if (c.old !== undefined) writeFileSync(join(repo, c.file), c.old, "utf8");
    gitOut(repo, ["add", "-A"]);
    gitOut(repo, ["commit", "-q", "-m", "old"]);

    if (c.new === undefined) unlinkSync(join(repo, c.file));
    else writeFileSync(join(repo, c.file), c.new, "utf8");
    if (c.mode === "staged") gitOut(repo, ["add", "-A"]);

    const mode = c.mode ?? "working";
    const full = await getGitDiff(repo, c.file, undefined, mode, { fullContext: true });
    const partial = await getGitDiff(repo, c.file, undefined, mode);

    const names = caseFileNames(c);
    const files: CaseFiles = { "full.diff": full.diff, "default.diff": partial.diff };
    if (c.old !== undefined) files[names.old] = c.old;
    if (c.new !== undefined) files[names.new] = c.new;
    return files;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

/**
 * Runs every case with the developer's global and system git config hidden
 * (diff.algorithm, diff.noprefix and the like would change the output).
 */
export async function buildDiffFixtures(): Promise<Map<string, CaseFiles>> {
  const restore = isolateGlobalGitConfig();
  try {
    const out = new Map<string, CaseFiles>();
    for (const c of DIFF_CASES) out.set(c.name, await diffCase(c));
    return out;
  } finally {
    restore();
  }
}

/** One entry of `cases.json`, the index the frontend tests load. */
export interface DiffCaseIndexEntry {
  name: string;
  file: string;
  mode: "working" | "staged";
  what: string;
  /** File names inside the case folder; null when that side doesn't exist. */
  old: string | null;
  new: string | null;
}

export function diffCaseIndex(): DiffCaseIndexEntry[] {
  return DIFF_CASES.map((c) => {
    const names = caseFileNames(c);
    return {
      name: c.name,
      file: c.file,
      mode: c.mode ?? "working",
      what: c.what,
      old: c.old === undefined ? null : names.old,
      new: c.new === undefined ? null : names.new,
    };
  });
}

export const indexJson = () => `${JSON.stringify(diffCaseIndex(), null, 2)}\n`;

/** Writes the corpus to `dir`: one folder per case, plus `cases.json`. */
export async function writeDiffFixtures(dir: string): Promise<void> {
  const built = await buildDiffFixtures();
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "cases.json"), indexJson(), "utf8");
  for (const [name, files] of built) {
    const caseDir = join(dir, name);
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });
    for (const [file, text] of Object.entries(files)) writeFileSync(join(caseDir, file), text, "utf8");
  }
}

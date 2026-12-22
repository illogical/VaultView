import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { api } from "../lib/api.js";
import type { GitStatus } from "../lib/types.js";
import { selectIsDirty, useAppStore } from "../store/index.js";

// Store tests run against a fake server: every fetch is recorded, and the test
// decides the response. A refused action must leave `calls` empty.

interface Call {
  method: string;
  url: string;
  body: Record<string, unknown> | undefined;
}

type Responder = (call: Call) => Response | Promise<Response>;

const INITIAL = useAppStore.getState();
const realFetch = globalThis.fetch;
let calls: Call[] = [];
let respond: Responder;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  calls = [];
  respond = (call) => json(500, { error: `unexpected request ${call.method} ${call.url}` });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(input),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  useAppStore.setState(INITIAL, true);
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const FILE = "00-Inbox/2026-01-01_sample.md";
const ORIGINAL = "---\r\ntype: note\r\n---\r\n\r\nHello\r\n";

function record(overrides: { path?: string; content?: string; mtimeMs?: number; gitStatus?: GitStatus } = {}) {
  return {
    path: overrides.path ?? FILE,
    frontmatter: { type: "note" },
    body: "Hello",
    content: overrides.content ?? ORIGINAL,
    mtimeMs: overrides.mtimeMs ?? 1000,
    gitStatus: overrides.gitStatus ?? "clean",
  };
}

/** Serves GET /api/vault/file with the given record and nothing else. */
function serveFile(rec: ReturnType<typeof record>): void {
  respond = (call) =>
    call.method === "GET" && call.url.startsWith("/api/vault/file?") ? json(200, rec) : json(500, { error: "unexpected" });
}

/** Loads FILE in the given git state and resets the call log. */
async function openFile(gitStatus: GitStatus = "clean"): Promise<void> {
  serveFile(record({ gitStatus }));
  await useAppStore.getState().loadFile(FILE);
  calls = [];
}

const state = () => useAppStore.getState();

describe("loading a file", () => {
  it("keeps the raw text and mtime, starts the draft from the text, and records the file as recent", async () => {
    await openFile("modified");
    expect(state().file).toMatchObject({ path: FILE, content: ORIGINAL, mtimeMs: 1000, gitStatus: "modified" });
    expect(state().draft).toBe(ORIGINAL);
    expect(state().loadState).toBe("ready");
    expect(state().recent).toEqual([FILE]);
    expect(state().statusByPath[FILE]).toBe("modified");
  });

  it("a 404 shows an error and removes the path from recent files", async () => {
    state().addRecent(FILE);
    respond = () => json(404, { error: "File not found: x", code: "NOT_FOUND" });
    await state().loadFile(FILE);
    expect(state().file).toBeNull();
    expect(state().loadState).toBe("error");
    expect(state().recent).toEqual([]);
  });
});

describe("editing and saving", () => {
  it("an edit makes the file dirty; a CRLF/LF difference alone does not", async () => {
    await openFile();
    state().setDraft(ORIGINAL.replace(/\r\n/g, "\n"));
    expect(selectIsDirty(state())).toBe(false);
    state().setDraft("changed");
    expect(selectIsDirty(state())).toBe(true);
  });

  it("save sends the loaded mtime and takes the git state from the response", async () => {
    await openFile("clean");
    state().setDraft("changed");
    respond = (call) =>
      call.method === "PUT"
        ? json(200, { path: FILE, mtimeMs: 2000, lineEndings: "crlf", gitStatus: "modified", frontmatterWarnings: [] })
        : json(500, {});

    expect(await state().save()).toBe(true);

    // The save also counts as an edit for the search palette's ranking.
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(["PUT /api/vault/file/raw", "POST /api/usage/events"]);
    expect(calls[1]?.body).toEqual({ path: FILE, kind: "edit" });
    expect(calls[0]?.url).toBe("/api/vault/file/raw");
    expect(calls[0]?.body).toEqual({ path: FILE, content: "changed", expectedMtimeMs: 1000 });
    expect(state().file).toMatchObject({ content: "changed", mtimeMs: 2000, gitStatus: "modified" });
    expect(state().statusByPath[FILE]).toBe("modified");
    expect(state().saveState).toBe("saved");
    expect(selectIsDirty(state())).toBe(false);
  });

  it("keeps the frontmatter warnings from the save response", async () => {
    await openFile();
    state().setDraft("no frontmatter");
    respond = () =>
      json(200, {
        path: FILE,
        mtimeMs: 2000,
        lineEndings: "lf",
        gitStatus: "modified",
        frontmatterWarnings: [{ field: "type", message: "Frontmatter is missing a non-empty 'type'" }],
      });
    await state().save();
    expect(state().warnings).toEqual([{ field: "type", message: "Frontmatter is missing a non-empty 'type'" }]);
  });

  it("409 STALE keeps the draft and the disk text, and reports the disk mtime", async () => {
    await openFile();
    state().setDraft("my edit");
    respond = () => json(409, { error: "File changed on disk", code: "STALE", currentMtimeMs: 3000 });

    expect(await state().save()).toBe(false);

    expect(state().saveState).toBe("stale");
    expect(state().staleMtimeMs).toBe(3000);
    expect(state().draft).toBe("my edit");
    expect(state().file?.content).toBe(ORIGINAL);
  });

  it("Overwrite sends no expectedMtimeMs at all, and saves", async () => {
    await openFile();
    state().setDraft("my edit");
    respond = () => json(409, { error: "changed", code: "STALE", currentMtimeMs: 3000 });
    await state().save();

    respond = () =>
      json(200, { path: FILE, mtimeMs: 4000, lineEndings: "lf", gitStatus: "modified", frontmatterWarnings: [] });
    expect(await state().save({ overwrite: true })).toBe(true);

    const body = calls[calls.length - 1]?.body ?? {};
    expect("expectedMtimeMs" in body).toBe(false);
    expect(body["content"]).toBe("my edit");
    expect(state().saveState).toBe("saved");
    expect(state().file?.mtimeMs).toBe(4000);
  });

  it("Reload from disk replaces the draft with the disk text", async () => {
    await openFile();
    state().setDraft("my edit");
    respond = () => json(409, { error: "changed", code: "STALE", currentMtimeMs: 3000 });
    await state().save();

    serveFile(record({ content: "disk text", mtimeMs: 3000 }));
    await state().reloadFromDisk();

    expect(state().draft).toBe("disk text");
    expect(state().saveState).toBe("idle");
    expect(state().staleMtimeMs).toBeNull();
  });

  it("saving a clean buffer makes no request (Ctrl+S with nothing to save)", async () => {
    await openFile();
    expect(await state().save()).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("refuses to save a non-markdown file, with no request", async () => {
    serveFile(record({ path: ".obsidian/app.json", content: "{}" }));
    await state().loadFile(".obsidian/app.json");
    calls = [];
    state().setDraft("{ }");
    expect(await state().save()).toBe(false);
    expect(calls).toHaveLength(0);
    expect(state().saveState).toBe("error");
  });

  it("revertDraft drops unsaved edits", async () => {
    await openFile();
    state().setDraft("changed");
    state().revertDraft();
    expect(state().draft).toBe(ORIGINAL);
    expect(selectIsDirty(state())).toBe(false);
  });
});

describe("git actions: the rules are enforced here, not only in the UI", () => {
  it("stage fetches an unknown state first, then stages", async () => {
    respond = (call) => {
      if (call.method === "GET" && call.url.startsWith("/api/vault/git/status")) {
        return json(200, [{ path: FILE, status: "untracked" }]);
      }
      if (call.method === "POST" && call.url === "/api/vault/git/stage") {
        return json(200, { path: FILE, state: "staged-new" });
      }
      return json(500, {});
    };

    await state().stage(FILE);

    expect(calls.map((c) => `${c.method} ${c.url.split("?")[0]}`)).toEqual([
      "GET /api/vault/git/status",
      "POST /api/vault/git/stage",
    ]);
    expect(state().statusByPath[FILE]).toBe("staged-new");
    expect(state().gitBusy).toBe(false);
  });

  it("commit is refused for modified-staged, with no request", async () => {
    state().setCommitMessage("msg");
    state().setDraft(ORIGINAL);
    useAppStore.setState({ statusByPath: { [FILE]: "modified-staged" } });

    await state().commit(FILE);

    expect(calls).toHaveLength(0);
    expect(state().gitError).toMatch(/Stage or discard the unstaged changes/);
  });

  it("commit with a blank message is refused, with no request", async () => {
    useAppStore.setState({ statusByPath: { [FILE]: "staged" } });
    state().setCommitMessage("   ");
    await state().commit(FILE);
    expect(calls).toHaveLength(0);
    expect(state().gitError).toBe("Enter a commit message.");
  });

  it("discard is refused for an untracked file, with no request", async () => {
    useAppStore.setState({ statusByPath: { [FILE]: "untracked" } });
    await state().discard(FILE);
    expect(calls).toHaveLength(0);
    expect(state().gitError).toMatch(/Discard is only available for modified files/);
  });

  it("discard is refused while the editor has unsaved edits, with no request", async () => {
    await openFile("modified");
    state().setDraft("unsaved");
    await state().discard(FILE);
    expect(calls).toHaveLength(0);
    expect(state().gitError).toMatch(/Save or reload first/);
  });

  it("discard restores the committed text and reloads the open file", async () => {
    await openFile("modified");
    respond = (call) => {
      if (call.method === "POST" && call.url === "/api/vault/git/discard") return json(200, { path: FILE, state: "clean" });
      if (call.method === "GET" && call.url.startsWith("/api/vault/file?")) {
        return json(200, record({ content: "committed text", mtimeMs: 5000, gitStatus: "clean" }));
      }
      return json(500, {});
    };

    await state().discard(FILE);

    expect(state().statusByPath[FILE]).toBe("clean");
    expect(state().draft).toBe("committed text");
    expect(state().file?.mtimeMs).toBe(5000);
  });

  it("commit from staged sends the message, records the commit, and clears the message", async () => {
    useAppStore.setState({ statusByPath: { [FILE]: "staged" } });
    state().setCommitMessage("  Add note  ");
    respond = () =>
      json(200, { path: FILE, state: "clean", commit: "abc1234def5678", message: "Add note" });

    await state().commit(FILE);

    expect(calls[0]?.body).toEqual({ path: FILE, message: "Add note" });
    expect(state().statusByPath[FILE]).toBe("clean");
    expect(state().commitMessage).toBe("");
    expect(state().lastCommit).toEqual({ path: FILE, commit: "abc1234def5678", message: "Add note" });
  });

  it("a server refusal is shown in gitError and the busy flag is cleared", async () => {
    useAppStore.setState({ statusByPath: { [FILE]: "modified" } });
    respond = () => json(503, { error: "The vault's git index is busy. Try again.", code: "GIT_LOCKED" });

    await state().stage(FILE);

    expect(state().gitError).toBe("The vault's git index is busy. Try again.");
    expect(state().gitBusy).toBe(false);
  });
});

describe("api.getStatus", () => {
  it("a path missing from the status list is clean", async () => {
    respond = () => json(200, []);
    expect(await api.getStatus(FILE)).toBe("clean");
  });
});

describe("recent files", () => {
  it("keeps the newest 10 without duplicates, newest first", () => {
    for (let i = 0; i < 12; i++) state().addRecent(`00-Inbox/n${i}.md`);
    expect(state().recent).toHaveLength(10);
    expect(state().recent[0]).toBe("00-Inbox/n11.md");

    state().addRecent("00-Inbox/n5.md");
    expect(state().recent[0]).toBe("00-Inbox/n5.md");
    expect(state().recent.filter((p) => p === "00-Inbox/n5.md")).toHaveLength(1);
  });
});

describe("usage and the palette", () => {
  const usagePosts = () => calls.filter((c) => c.url === "/api/usage/events").map((c) => c.body);

  beforeEach(() => {
    respond = (call) => (call.url === "/api/usage/events" ? json(200, {}) : json(500, {}));
    useAppStore.setState({ usage: {}, usageFetchedAt: null, usageUnavailable: false, paletteOpen: false, paletteMode: "all" });
    state().noteVisit(null, "other");
  });

  it("a palette open counts at once and updates the local ranking", () => {
    state().noteVisit("a.md", "palette");
    expect(usagePosts()).toEqual([{ path: "a.md", kind: "view" }]);
    expect(state().usage["a.md"]).toMatchObject({ views: 1, score: 1 });
  });

  it("any other open needs the 10-second dwell", () => {
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    try {
      state().noteVisit("b.md", "other");
      state().noteTick();
      expect(usagePosts()).toEqual([]);
      now += 10_000;
      state().noteTick();
      state().noteTick();
      expect(usagePosts()).toEqual([{ path: "b.md", kind: "view" }]);
    } finally {
      Date.now = realNow;
    }
  });

  it("loads usage with the server's clock and resets one file or all", async () => {
    respond = (call) => {
      if (call.method === "GET") {
        return json(200, { now: 5000, files: [{ path: "a.md", score: 2, views: 2, edits: 0, lastAt: 4000, count30d: 2, weeks: [0, 0, 0, 0, 2] }, { path: "b.md", score: 1, views: 1, edits: 0, lastAt: 4000, count30d: 1, weeks: [0, 0, 0, 0, 1] }] });
      }
      return json(200, { reset: 1 });
    };
    await state().loadUsage({ force: true });
    expect(state().usage["a.md"]).toMatchObject({ score: 2, scoreAt: 5000 });
    await state().resetUsage("a.md");
    expect(Object.keys(state().usage)).toEqual(["b.md"]);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", url: "/api/usage?path=a.md" });
    await state().resetUsage();
    expect(state().usage).toEqual({});
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", url: "/api/usage" });
  });

  it("an unavailable usage store leaves the palette unranked", async () => {
    respond = () => json(503, { error: "usage store needs Bun" });
    await state().loadUsage({ force: true });
    expect(state().usageUnavailable).toBe(true);
    expect(state().usage).toEqual({});
  });

  it("toggles the palette per mode", () => {
    state().togglePalette("all");
    expect(state()).toMatchObject({ paletteOpen: true, paletteMode: "all" });
    state().togglePalette("files");
    expect(state()).toMatchObject({ paletteOpen: true, paletteMode: "files" });
    state().togglePalette("files");
    expect(state().paletteOpen).toBe(false);
  });
});

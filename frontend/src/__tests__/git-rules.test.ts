import { describe, expect, it } from "vitest";
import type { GitStatus } from "../lib/types.js";
import {
  canCommit,
  canDiscard,
  canStage,
  canUnstage,
  diffModesFor,
  hasUnstagedWarning,
  isEditablePath,
} from "../lib/git-rules.js";

const ALL: GitStatus[] = ["clean", "modified", "staged", "staged-new", "modified-staged", "untracked"];

describe("git-rules: which actions each state allows (SPECIFICATION.md §4.2, plan §B5)", () => {
  it("stage: modified, modified-staged and untracked", () => {
    expect(ALL.filter(canStage)).toEqual(["modified", "modified-staged", "untracked"]);
  });

  it("unstage: any state that has something staged", () => {
    expect(ALL.filter(canUnstage)).toEqual(["staged", "staged-new", "modified-staged"]);
  });

  it("discard: only modified and modified-staged, never untracked", () => {
    expect(ALL.filter(canDiscard)).toEqual(["modified", "modified-staged"]);
    expect(canDiscard("untracked")).toBe(false);
  });

  it("commit: only staged and staged-new; refused for modified-staged (DevPlanner doc 11)", () => {
    expect(ALL.filter(canCommit)).toEqual(["staged", "staged-new"]);
    expect(canCommit("modified-staged")).toBe(false);
    expect(canCommit("untracked")).toBe(false);
  });

  it("warns for modified-staged only", () => {
    expect(ALL.filter(hasUnstagedWarning)).toEqual(["modified-staged"]);
  });
});

describe("git-rules: diff modes per state", () => {
  it.each([
    ["clean", ["working"]],
    ["modified", ["working"]],
    ["staged", ["staged"]],
    ["staged-new", ["staged"]],
    ["modified-staged", ["staged", "working"]],
    ["untracked", []],
  ] as const)("%s offers %j", (state, modes) => {
    expect(diffModesFor(state)).toEqual(modes);
  });
});

describe("git-rules: editable paths", () => {
  it("only markdown is editable, in any case", () => {
    expect(isEditablePath("00-Inbox/note.md")).toBe(true);
    expect(isEditablePath("00-Inbox/NOTE.MD")).toBe(true);
    expect(isEditablePath(".obsidian/app.json")).toBe(false);
    expect(isEditablePath(".gitignore")).toBe(false);
    expect(isEditablePath("notes.md.bak")).toBe(false);
  });
});

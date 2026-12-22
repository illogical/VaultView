import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { GitPanelView, type GitPanelViewProps } from "../components/doc/GitPanelView.js";
import { StaleNotice } from "../components/doc/StaleNotice.js";
import type { GitStatus } from "../lib/types.js";

// Renders the presentational panel directly (the store's SSR snapshot is its
// initial state, so the container can't be rendered this way). The assertions
// are on the buttons a user would see for each state.

const PATH = "00-Inbox/2026-01-01_sample.md";
const noop = () => undefined;

function panel(state: GitStatus | undefined, overrides: Partial<GitPanelViewProps> = {}): string {
  const props: GitPanelViewProps = {
    path: PATH,
    state,
    dirty: false,
    busy: false,
    error: null,
    commitMessage: "",
    lastCommit: null,
    onMessageChange: noop,
    onStage: noop,
    onUnstage: noop,
    onDiscard: noop,
    onCommit: noop,
    ...overrides,
  };
  return renderToStaticMarkup(
    <MemoryRouter>
      <GitPanelView {...props} />
    </MemoryRouter>,
  );
}

const hasButton = (html: string, label: string) => html.includes(`>${label}</button>`);

describe("GitPanelView: buttons per state (plan §B5)", () => {
  it("untracked: Stage only, never Discard, no commit form", () => {
    const html = panel("untracked");
    expect(hasButton(html, "Stage")).toBe(true);
    expect(hasButton(html, "Discard")).toBe(false);
    expect(hasButton(html, "Unstage")).toBe(false);
    expect(hasButton(html, "Commit")).toBe(false);
    expect(html).toContain("Not tracked by git yet");
  });

  it("modified: Stage and Discard, no commit", () => {
    const html = panel("modified");
    expect(hasButton(html, "Stage")).toBe(true);
    expect(hasButton(html, "Discard")).toBe(true);
    expect(hasButton(html, "Unstage")).toBe(false);
    expect(hasButton(html, "Commit")).toBe(false);
  });

  it("staged: Unstage and Commit, no Stage or Discard", () => {
    const html = panel("staged", { commitMessage: "Update" });
    expect(hasButton(html, "Unstage")).toBe(true);
    expect(hasButton(html, "Commit")).toBe(true);
    expect(hasButton(html, "Stage")).toBe(false);
    expect(hasButton(html, "Discard")).toBe(false);
    expect(html).toContain("<textarea");
  });

  it("staged-new: Unstage and Commit", () => {
    const html = panel("staged-new");
    expect(hasButton(html, "Unstage")).toBe(true);
    expect(hasButton(html, "Commit")).toBe(true);
    expect(hasButton(html, "Discard")).toBe(false);
  });

  it("modified-staged: the warning, Stage/Unstage/Discard, and no commit", () => {
    const html = panel("modified-staged");
    expect(html).toContain("Staged, with unstaged changes.");
    expect(hasButton(html, "Stage")).toBe(true);
    expect(hasButton(html, "Unstage")).toBe(true);
    expect(hasButton(html, "Discard")).toBe(true);
    expect(hasButton(html, "Commit")).toBe(false);
    expect(html).not.toContain("<textarea");
  });

  it("modified-staged links to both the staged and the working diff", () => {
    const html = panel("modified-staged");
    expect(html).toContain("/diff?path=00-Inbox%2F2026-01-01_sample.md&amp;mode=staged");
    expect(html).toContain("/diff?path=00-Inbox%2F2026-01-01_sample.md&amp;mode=working");
  });

  it("untracked has no diff link, since there is nothing to diff", () => {
    expect(panel("untracked")).not.toContain("/diff?");
  });

  it("clean: says so and offers no actions", () => {
    const html = panel("clean");
    expect(html).toContain("All changes committed.");
    expect(hasButton(html, "Stage")).toBe(false);
    expect(hasButton(html, "Commit")).toBe(false);
  });

  it("the Commit button is disabled while the message is blank", () => {
    const html = panel("staged", { commitMessage: "   " });
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Commit<\/button>/);
  });
});

describe("GitPanelView: unsaved edits and errors", () => {
  it("Discard is disabled while the editor has unsaved edits", () => {
    const html = panel("modified", { dirty: true });
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Discard<\/button>/);
    expect(html).toContain("Unsaved editor changes are not part of git yet.");
  });

  it("shows a refusal from the store", () => {
    expect(panel("modified", { error: "Save or reload first" })).toContain("Save or reload first");
  });

  it("shows the last commit's short SHA", () => {
    const html = panel("clean", { lastCommit: { commit: "abc1234def5678", message: "Add note" } });
    expect(html).toContain("Committed abc1234");
  });

  it("while the state is unknown, shows a checking message and no buttons", () => {
    const html = panel(undefined);
    expect(html).toContain("Checking git status");
    expect(hasButton(html, "Stage")).toBe(false);
  });
});

describe("StaleNotice", () => {
  it("offers exactly Reload and Overwrite", () => {
    const html = renderToStaticMarkup(<StaleNotice onReload={noop} onOverwrite={noop} />);
    expect(html).toContain("Reload from disk");
    expect(html).toContain("Overwrite with my edits");
    expect(html).toContain("This file changed on disk");
    expect(html).toContain('role="alert"');
  });
});

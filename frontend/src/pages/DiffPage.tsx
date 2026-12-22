import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DiffView } from "../components/doc/DiffView.js";
import { DocHeader } from "../components/doc/DocHeader.js";
import { EmptyState } from "../components/doc/EmptyState.js";
import { GitPanel } from "../components/doc/GitPanel.js";
import { Notice } from "../components/doc/Notice.js";
import { useDocumentTitle, useRoutePath } from "../hooks/doc-hooks.js";
import { api, messageOf } from "../lib/api.js";
import { DIFF_MODE_LABEL, diffModesFor } from "../lib/git-rules.js";
import type { DiffMode } from "../lib/types.js";
import { useAppStore } from "../store/index.js";

// The diff's new side per mode; the old side is always HEAD.
const NEW_SIDE: Record<DiffMode, string> = {
  working: "Working tree",
  staged: "Index (staged)",
};

type DiffResult = { key: string; diff: string } | { key: string; error: string };

export function DiffPage() {
  const path = useRoutePath();
  const [params] = useSearchParams();
  useDocumentTitle(path);

  const state = useAppStore((s) => (path ? s.statusByPath[path] : undefined));
  const refreshStatus = useAppStore((s) => s.refreshStatus);
  const gitOpen = useAppStore((s) => s.gitPanelOpen);
  const toggleGitPanel = useAppStore((s) => s.toggleGitPanel);
  const [result, setResult] = useState<DiffResult | null>(null);

  // The mode tabs depend on the file's state, so fetch it first.
  useEffect(() => {
    if (path) refreshStatus(path).catch(() => undefined);
  }, [path, refreshStatus]);

  const modes = state === undefined ? [] : diffModesFor(state);
  const requested = params.get("mode");
  const mode: DiffMode | undefined = modes.find((m) => m === requested) ?? modes[0];

  // Fetch the diff for the current file, mode and state. `key` tags the result so a late answer can't show up for a different request.
  useEffect(() => {
    if (!path || !mode || state === undefined) return;
    const key = `${path}|${mode}|${state}`;
    let active = true;
    api
      .getDiff(path, mode, { full: true })
      .then((r) => {
        if (active) setResult({ key, diff: r.diff });
      })
      .catch((err: unknown) => {
        if (active) setResult({ key, error: messageOf(err) });
      });
    return () => {
      active = false;
    };
  }, [path, mode, state]);

  if (!path) {
    return <EmptyState title="No file open">Open a file from Browse or Recent files to see its changes.</EmptyState>;
  }

  const currentKey = state !== undefined && mode ? `${path}|${mode}|${state}` : null;
  const shown = result && result.key === currentKey ? result : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DocHeader path={path} gitOpen={gitOpen} onToggleGit={toggleGitPanel} />
      {gitOpen && <GitPanel path={path} />}

      {state === undefined && <p className="px-4 py-3 text-sm text-gray-500">Checking git status…</p>}

      {state === "untracked" && (
        <div className="px-4 pt-3">
          <Notice tone="info">
            Not tracked by git, so there is no committed version to compare against. Stage the file to start tracking
            it, and its changes will show here.
          </Notice>
        </div>
      )}

      {modes.length > 0 && (
        <nav aria-label="Diff mode" className="flex items-center gap-1 border-b border-gray-750 px-4 py-2">
          {modes.map((m) => (
            <Link
              key={m}
              to={`/diff?path=${encodeURIComponent(path)}&mode=${m}`}
              aria-current={m === mode ? "page" : undefined}
              className={`rounded px-3 py-1 text-sm ${m === mode ? "bg-gray-850 text-link" : "text-gray-400 hover:text-gray-200"}`}
            >
              {DIFF_MODE_LABEL[m]}
            </Link>
          ))}
        </nav>
      )}

      {state === "staged-new" && mode === "staged" && (
        <div className="px-4 pt-3">
          <Notice tone="info">New file, with no previous commit. The staged diff shows the whole file as added.</Notice>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {shown && "error" in shown && (
          <div className="px-6 py-4">
            <Notice tone="error">{shown.error}</Notice>
          </div>
        )}
        {shown && "diff" in shown && mode && <DiffView diff={shown.diff} leftLabel="HEAD" rightLabel={NEW_SIDE[mode]} />}
        {!shown && mode && <p className="px-6 py-4 text-sm text-gray-500">Loading diff…</p>}
      </div>
    </div>
  );
}

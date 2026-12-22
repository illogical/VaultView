import { useEffect } from "react";
import { Link } from "react-router-dom";
import { DocHeader } from "../components/doc/DocHeader.js";
import { EditorPane } from "../components/doc/EditorPane.js";
import { EmptyState } from "../components/doc/EmptyState.js";
import { GitPanel } from "../components/doc/GitPanel.js";
import { MarkdownPreview } from "../components/doc/MarkdownPreview.js";
import { Notice } from "../components/doc/Notice.js";
import { StaleNotice } from "../components/doc/StaleNotice.js";
import { useDocumentTitle, useFileLoader, useGitStatusPolling, useRoutePath } from "../hooks/doc-hooks.js";
import { stripFrontmatter } from "../lib/markdown.js";
import { isEditablePath } from "../lib/git-rules.js";
import { selectIsDirty, useAppStore } from "../store/index.js";
import type { SaveState } from "../store/types.js";

function saveLabel(saveState: SaveState, dirty: boolean): string {
  if (saveState === "saving") return "Saving…";
  if (saveState === "stale") return "Not saved: the file changed on disk";
  if (saveState === "error") return "Save failed";
  if (dirty) return "Unsaved changes";
  if (saveState === "saved") return "Saved";
  return "";
}

export function EditorPage() {
  const path = useRoutePath();
  useFileLoader(path);
  useGitStatusPolling(path);
  useDocumentTitle(path);

  const file = useAppStore((s) => s.file);
  const draft = useAppStore((s) => s.draft);
  const loadState = useAppStore((s) => s.loadState);
  const loadError = useAppStore((s) => s.loadError);
  const saveState = useAppStore((s) => s.saveState);
  const saveError = useAppStore((s) => s.saveError);
  const warnings = useAppStore((s) => s.warnings);
  const state = useAppStore((s) => (path ? s.statusByPath[path] : undefined));
  const gitOpen = useAppStore((s) => s.gitPanelOpen);
  const toggleGitPanel = useAppStore((s) => s.toggleGitPanel);
  const setDraft = useAppStore((s) => s.setDraft);
  const save = useAppStore((s) => s.save);
  const reloadFromDisk = useAppStore((s) => s.reloadFromDisk);
  const dirty = useAppStore(selectIsDirty);

  // Ctrl+S / Cmd+S saves. The browser's save-page dialog is suppressed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  if (!path) {
    return <EmptyState title="No file open">Pick a file under Browse, or one from Recent files, to edit it.</EmptyState>;
  }

  if (!isEditablePath(path)) {
    return (
      <EmptyState title="This file can't be edited here">
        Only markdown (.md) files can be saved from the editor. <Link className="text-link" to={`/view?path=${encodeURIComponent(path)}`}>View it instead</Link>.
      </EmptyState>
    );
  }

  const current = file?.path === path ? file : null;
  if (!current) {
    return loadState === "error" ? (
      <div className="px-6 py-4">
        <Notice tone="error">{loadError}</Notice>
      </div>
    ) : (
      <p className="px-6 py-4 text-sm text-gray-500">Loading…</p>
    );
  }

  const text = draft ?? "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DocHeader path={path} state={state} gitOpen={gitOpen} onToggleGit={toggleGitPanel}>
        <Link
          to={`/view?path=${encodeURIComponent(path)}`}
          className="rounded px-2 py-1 text-xs text-gray-400 hover:bg-gray-850 hover:text-gray-200"
        >
          View
        </Link>
      </DocHeader>
      {gitOpen && <GitPanel path={path} />}

      <div className="flex flex-wrap items-center gap-3 border-b border-gray-750 px-4 py-2 text-xs text-gray-400">
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saveState === "saving"}
          className="rounded border border-blue-800 bg-blue-900/50 px-2.5 py-1 text-blue-200 hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Save (Ctrl+S)
        </button>
        <span aria-live="polite">{saveLabel(saveState, dirty)}</span>
      </div>

      {(saveState === "stale" || saveState === "error" || warnings.length > 0) && (
        <div className="space-y-2 px-4 pt-3">
          {saveState === "stale" && (
            <StaleNotice
              onOverwrite={() => void save({ overwrite: true })}
              onReload={() => {
                if (!dirty || window.confirm("Reload from disk? Your unsaved edits will be lost.")) {
                  void reloadFromDisk();
                }
              }}
            />
          )}
          {saveState === "error" && saveError && <Notice tone="error">{saveError}</Notice>}
          {warnings.length > 0 && (
            <Notice tone="warn">
              <p>
                <strong>Saved, with frontmatter warnings.</strong> The file was written as you wrote it. Agents and
                the strict API may reject it until these are fixed:
              </p>
              <ul className="mt-1 list-disc pl-5">
                {warnings.map((w) => (
                  <li key={`${w.field}:${w.message}`}>
                    <span className="font-mono">{w.field}</span>: {w.message}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
        <EditorPane value={text} onChange={setDraft} className="h-full" />
        <div className="min-h-0 overflow-y-auto">
          <MarkdownPreview markdown={stripFrontmatter(text)} />
        </div>
      </div>
    </div>
  );
}

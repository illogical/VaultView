import { Link } from "react-router-dom";
import { DocHeader } from "../components/doc/DocHeader.js";
import { EmptyState } from "../components/doc/EmptyState.js";
import { GitPanel } from "../components/doc/GitPanel.js";
import { MarkdownPreview } from "../components/doc/MarkdownPreview.js";
import { Notice } from "../components/doc/Notice.js";
import { useDocumentTitle, useFileLoader, useGitStatusPolling, useRoutePath } from "../hooks/doc-hooks.js";
import { stripFrontmatter } from "../lib/markdown.js";
import { useAppStore } from "../store/index.js";

export function ViewPage() {
  const path = useRoutePath();
  useFileLoader(path);
  useGitStatusPolling(path);
  useDocumentTitle(path);

  const file = useAppStore((s) => s.file);
  const loadState = useAppStore((s) => s.loadState);
  const loadError = useAppStore((s) => s.loadError);
  const state = useAppStore((s) => (path ? s.statusByPath[path] : undefined));
  const gitOpen = useAppStore((s) => s.gitPanelOpen);
  const toggleGitPanel = useAppStore((s) => s.toggleGitPanel);

  if (!path) {
    return (
      <EmptyState title="No file open">Pick a file under Browse, or one from Recent files.</EmptyState>
    );
  }

  // Shows the saved text (file.content), not an unsaved draft.
  const current = file?.path === path ? file : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DocHeader path={path} state={state} gitOpen={gitOpen} onToggleGit={toggleGitPanel}>
        <Link
          to={`/editor?path=${encodeURIComponent(path)}`}
          className="rounded border border-link/30 bg-link/10 px-2.5 py-1 text-xs text-link hover:bg-link/20"
        >
          Edit
        </Link>
      </DocHeader>
      {gitOpen && <GitPanel path={path} />}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loadState === "error" && !current && (
          <div className="px-6 py-4">
            <Notice tone="error">{loadError}</Notice>
          </div>
        )}
        {current ? (
          <MarkdownPreview markdown={stripFrontmatter(current.content)} />
        ) : (
          loadState !== "error" && <p className="px-6 py-4 text-sm text-gray-500">Loading…</p>
        )}
      </div>
    </div>
  );
}

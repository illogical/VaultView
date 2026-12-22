import { Link } from "react-router-dom";
import type { KeyboardEvent } from "react";
import type { GitStatus } from "../../lib/types.js";
import {
  canCommit,
  canDiscard,
  canStage,
  canUnstage,
  DIFF_MODE_LABEL,
  diffModesFor,
  GIT_STATE_LABEL,
  hasUnstagedWarning,
} from "../../lib/git-rules.js";
import { Notice } from "./Notice.js";

export interface GitPanelViewProps {
  path: string;
  state: GitStatus | undefined;
  /** Unsaved editor edits exist for this file. */
  dirty: boolean;
  busy: boolean;
  error: string | null;
  commitMessage: string;
  lastCommit: { commit: string; message: string } | null;
  onMessageChange: (message: string) => void;
  onStage: () => void;
  onUnstage: () => void;
  onDiscard: () => void;
  onCommit: () => void;
}

const button =
  "rounded border px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The git panel body. Buttons are chosen by the state rules in lib/git-rules.ts:
 * commit only for staged / staged-new, discard never for untracked, and a
 * warning for modified-staged. It takes all its data as props so it can be
 * rendered without the store.
 */
export function GitPanelView({
  path,
  state,
  dirty,
  busy,
  error,
  commitMessage,
  lastCommit,
  onMessageChange,
  onStage,
  onUnstage,
  onDiscard,
  onCommit,
}: GitPanelViewProps) {
  const encodedPath = encodeURIComponent(path);

  if (state === undefined) {
    return <p className="px-4 py-3 text-sm text-gray-500">Checking git status…</p>;
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canCommit(state) && !busy && commitMessage.trim()) onCommit();
    }
  };

  return (
    <section aria-label="Git actions" className="space-y-3 border-b border-gray-750 bg-gray-850/40 px-4 py-3 text-sm">
      <div className="flex items-center gap-2 text-gray-300">
        <span className="font-medium">Git</span>
        <span className="text-xs text-gray-500">{GIT_STATE_LABEL[state]}</span>
      </div>

      {hasUnstagedWarning(state) && (
        <Notice tone="warn">
          <strong>Staged, with unstaged changes.</strong> Commit is disabled until the unstaged changes are
          staged or discarded, so a commit can't leave part of the file behind.
        </Notice>
      )}

      {state === "untracked" && (
        <p className="text-xs text-gray-500">Not tracked by git yet. Stage it to start tracking.</p>
      )}

      {state === "clean" && <p className="text-xs text-gray-400">All changes committed.</p>}

      {dirty && (
        <Notice tone="info">
          Unsaved editor changes are not part of git yet. Save first to include them.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        {canStage(state) && (
          <button type="button" onClick={onStage} disabled={busy} className={`${button} border-blue-800 bg-blue-900/50 text-blue-300 hover:bg-blue-900`}>
            Stage
          </button>
        )}
        {canUnstage(state) && (
          <button type="button" onClick={onUnstage} disabled={busy} className={`${button} border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700`}>
            Unstage
          </button>
        )}
        {canDiscard(state) && (
          <button
            type="button"
            onClick={onDiscard}
            disabled={busy || dirty}
            title={dirty ? "Save or reload first" : "Restore the committed version and drop unstaged changes"}
            className={`${button} border-red-800 bg-red-900/50 text-red-300 hover:bg-red-900`}
          >
            Discard
          </button>
        )}
      </div>

      {diffModesFor(state).length > 0 && (
        <div className="flex flex-col gap-1">
          {diffModesFor(state).map((mode) => (
            <Link
              key={mode}
              to={`/diff?path=${encodedPath}&mode=${mode}`}
              className="rounded border border-gray-700 px-2 py-1 text-left text-xs text-gray-300 hover:bg-gray-800"
            >
              View {DIFF_MODE_LABEL[mode]}
            </Link>
          ))}
        </div>
      )}

      {canCommit(state) && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-400" htmlFor="commit-message">
            Commit message (Enter to commit, Shift+Enter for a new line)
          </label>
          <textarea
            id="commit-message"
            rows={3}
            value={commitMessage}
            onChange={(e) => onMessageChange(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full resize-none rounded border border-gray-700 bg-gray-900 p-2 text-sm text-gray-200 outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={onCommit}
            disabled={busy || !commitMessage.trim()}
            className={`${button} w-full border-green-800 bg-green-900/60 py-1.5 text-sm text-green-100 hover:bg-green-800`}
          >
            Commit
          </button>
        </div>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      {lastCommit && !error && (
        <Notice tone="success">
          Committed {lastCommit.commit.slice(0, 7)}: {lastCommit.message.split("\n")[0]}
        </Notice>
      )}
    </section>
  );
}

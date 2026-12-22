import { useEffect } from "react";
import { useAppStore, selectIsDirtyFor } from "../../store/index.js";
import { basename } from "../../lib/git-rules.js";
import { GitPanelView } from "./GitPanelView.js";

/** Connects the git panel to the store. Each action checks its rule before it sends a request. */
export function GitPanel({ path }: { path: string }) {
  const state = useAppStore((s) => s.statusByPath[path]);
  const dirty = useAppStore(selectIsDirtyFor(path));
  const busy = useAppStore((s) => s.gitBusy);
  const error = useAppStore((s) => s.gitError);
  const commitMessage = useAppStore((s) => s.commitMessage);
  const lastCommit = useAppStore((s) => s.lastCommit);
  const setCommitMessage = useAppStore((s) => s.setCommitMessage);
  const refreshStatus = useAppStore((s) => s.refreshStatus);
  const stage = useAppStore((s) => s.stage);
  const unstage = useAppStore((s) => s.unstage);
  const discard = useAppStore((s) => s.discard);
  const commit = useAppStore((s) => s.commit);

  // Refresh when the panel opens or the file changes, so the buttons never reflect a stale state.
  useEffect(() => {
    refreshStatus(path).catch(() => undefined);
  }, [path, refreshStatus]);

  // A brand-new file gets a default message. It never overwrites a message the user has typed.
  useEffect(() => {
    if (state === "staged-new" && !useAppStore.getState().commitMessage.trim()) {
      setCommitMessage(`Add ${basename(path)}`);
    }
  }, [state, path, setCommitMessage]);

  return (
    <GitPanelView
      path={path}
      state={state}
      dirty={dirty}
      busy={busy}
      error={error}
      commitMessage={commitMessage}
      lastCommit={lastCommit && lastCommit.path === path ? lastCommit : null}
      onMessageChange={setCommitMessage}
      onStage={() => void stage(path)}
      onUnstage={() => void unstage(path)}
      onDiscard={() => void discard(path)}
      onCommit={() => void commit(path)}
    />
  );
}

import { useEffect, useMemo, useState } from "react";
import type { FileRecord, GitDiffResult, TreeNode } from "../../lib/types.js";
import { getFile, getGitDiff, getTree } from "../../lib/api.js";
import { FolderColumn } from "./FolderColumn.js";
import { FileColumn } from "./FileColumn.js";
import { FileBreadcrumb } from "./FileBreadcrumb.js";
import { MarkdownPreview } from "./MarkdownPreview.js";
import { DiffView } from "./DiffView.js";

function findChildren(tree: TreeNode[], segments: string[]): TreeNode[] {
  let level = tree;
  for (const segment of segments) {
    const folder = level.find((n) => n.type === "folder" && n.name === segment);
    level = folder?.children ?? [];
  }
  return level;
}

export function FileBrowserColumns() {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [segments, setSegments] = useState<string[]>([]);
  const [selected, setSelected] = useState<FileRecord | null>(null);
  const [diff, setDiff] = useState<GitDiffResult | null>(null);
  const [mode, setMode] = useState<"preview" | "diff">("preview");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTree()
      .then(setTree)
      .catch((err: Error) => setError(err.message));
  }, []);

  const currentNodes = useMemo(() => findChildren(tree, segments), [tree, segments]);
  const folders = currentNodes.filter((n) => n.type === "folder");
  const files = currentNodes.filter((n) => n.type === "file");

  function openFolder(folder: TreeNode) {
    setSegments((prev) => [...prev, folder.name]);
  }

  function navigateBreadcrumb(depth: number) {
    setSegments((prev) => prev.slice(0, depth));
  }

  async function selectFile(file: TreeNode) {
    setMode("preview");
    try {
      const record = await getFile(file.path);
      setSelected(record);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function showDiff() {
    if (!selected) return;
    try {
      const result = await getGitDiff(selected.path);
      setDiff(result);
      setMode("diff");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex h-full flex-col">
      <FileBreadcrumb segments={segments} onNavigate={navigateBreadcrumb} />
      <div className="flex min-h-0 flex-1">
        <FolderColumn folders={folders} onOpen={openFolder} />
        <FileColumn files={files} selectedPath={selected?.path ?? null} onSelect={selectFile} />
        <div className="min-w-0 flex-1 overflow-y-auto">
          {error && <div className="px-6 py-4 text-sm text-red-400">{error}</div>}
          {selected && (
            <div>
              <div className="flex items-center gap-3 border-b border-gray-750 px-6 py-2 text-sm">
                <span className="font-mono text-gray-400">{selected.path}</span>
                <button
                  type="button"
                  onClick={() => setMode("preview")}
                  className={mode === "preview" ? "text-link" : "text-gray-500 hover:text-link"}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={showDiff}
                  className={mode === "diff" ? "text-link" : "text-gray-500 hover:text-link"}
                >
                  Compare
                </button>
              </div>
              {mode === "preview" && <MarkdownPreview markdown={selected.body} />}
              {mode === "diff" && diff && <DiffView diff={diff.diff} ref={diff.ref} />}
            </div>
          )}
          {!selected && !error && <div className="px-6 py-4 text-sm text-gray-500">Select a file to preview.</div>}
        </div>
      </div>
    </div>
  );
}

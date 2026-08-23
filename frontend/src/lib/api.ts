import type { FileRecord, GitDiffResult, TreeNode } from "./types.js";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function getTree(subPath?: string): Promise<TreeNode[]> {
  const qs = subPath ? `?path=${encodeURIComponent(subPath)}` : "";
  return fetchJson(`/api/vault/tree${qs}`);
}

export function getFile(path: string): Promise<FileRecord> {
  return fetchJson(`/api/vault/file?path=${encodeURIComponent(path)}`);
}

export function getGitDiff(path: string, ref?: string): Promise<GitDiffResult> {
  const qs = new URLSearchParams({ path, ...(ref ? { ref } : {}) });
  return fetchJson(`/api/vault/git/diff?${qs.toString()}`);
}

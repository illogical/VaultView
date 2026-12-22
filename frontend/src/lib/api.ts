import type {
  DiffMode,
  GitCommitResult,
  GitDiffResult,
  GitOpResult,
  GitStatus,
  GitStatusEntry,
  RawSaveResult,
  TreeNode,
  UsageListDto,
  VaultFile,
} from "./types.js";

/** An API error with the fields the UI branches on (SPECIFICATION.md §4.1). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
    readonly currentMtimeMs: number | undefined,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof body["error"] === "string" ? body["error"] : `Request failed: ${res.status}`;
    const code = typeof body["code"] === "string" ? body["code"] : undefined;
    const currentMtimeMs = typeof body["currentMtimeMs"] === "number" ? body["currentMtimeMs"] : undefined;
    throw new ApiError(message, res.status, code, currentMtimeMs);
  }
  return body as T;
}

function postJson<T>(url: string, payload: unknown): Promise<T> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function query(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

export const api = {
  /** `gitStatus: false` skips the server's status scan; get the dots from getAllStatuses(). */
  getTree(subPath?: string, options: { gitStatus?: boolean; signal?: AbortSignal } = {}): Promise<TreeNode[]> {
    const params: Record<string, string> = {};
    if (subPath) params["path"] = subPath;
    if (options.gitStatus === false) params["gitStatus"] = "false";
    const qs = query(params);
    return request<TreeNode[]>(`/api/vault/tree${qs ? `?${qs}` : ""}`, options.signal ? { signal: options.signal } : undefined);
  },

  /** Every non-clean file in the vault; a path not listed is clean. */
  getAllStatuses(options: { signal?: AbortSignal } = {}): Promise<GitStatusEntry[]> {
    return request<GitStatusEntry[]>("/api/vault/git/status", options.signal ? { signal: options.signal } : undefined);
  },

  getFile(path: string): Promise<VaultFile> {
    return request<VaultFile>(`/api/vault/file?${query({ path })}`);
  },

  /** Status of one file. The route lists only non-clean files, so a missing entry means clean. */
  async getStatus(path: string): Promise<GitStatus> {
    const entries = await request<GitStatusEntry[]>(`/api/vault/git/status?${query({ path })}`);
    return entries.find((entry) => entry.path === path)?.status ?? "clean";
  },

  /** `full` asks for the whole file as context (context=full), which the side-by-side viewer needs. */
  getDiff(path: string, mode: DiffMode, options: { full?: boolean } = {}): Promise<GitDiffResult> {
    const params = options.full ? { path, mode, context: "full" } : { path, mode };
    return request<GitDiffResult>(`/api/vault/git/diff?${query(params)}`);
  },

  saveRaw(input: { path: string; content: string; expectedMtimeMs?: number }): Promise<RawSaveResult> {
    return request<RawSaveResult>("/api/vault/file/raw", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  },

  stage(path: string): Promise<GitOpResult> {
    return postJson<GitOpResult>("/api/vault/git/stage", { path });
  },

  unstage(path: string): Promise<GitOpResult> {
    return postJson<GitOpResult>("/api/vault/git/unstage", { path });
  },

  discard(path: string): Promise<GitOpResult> {
    return postJson<GitOpResult>("/api/vault/git/discard", { path });
  },

  commit(path: string, message: string): Promise<GitCommitResult> {
    return postJson<GitCommitResult>("/api/vault/git/commit", { path, message });
  },

  /** Usage for the search palette's ranking (SPECIFICATION.md §4.5). */
  getUsage(): Promise<UsageListDto> {
    return request<UsageListDto>("/api/usage");
  },

  recordUsage(path: string, kind: "view" | "edit"): Promise<{ path: string; score: number; lastAt: number }> {
    return postJson("/api/usage/events", { path, kind });
  },

  /** One file's ranking, or all of them when `path` is omitted. */
  resetUsage(path?: string): Promise<{ reset: number }> {
    return request<{ reset: number }>(`/api/usage${path ? `?${query({ path })}` : ""}`, { method: "DELETE" });
  },
};

import { resolve } from "node:path";

/**
 * Per-vault write serialization (plan §A7). Every operation that mutates the
 * git index or a vault file through VaultView — stage, unstage, discard,
 * commit, raw save — runs inside `withVaultWriteLock`, so two overlapping
 * requests never race for `.git/index.lock` and a precondition check (e.g.
 * "is this file staged?", "is the mtime still what the editor loaded?")
 * can't go stale before the write it guards.
 *
 * In-process only: it serializes this server's own requests. Other processes
 * touching the repo (Obsidian Git, a host terminal) are handled by the
 * index.lock retry in vault-git.service.ts.
 */
const tails = new Map<string, Promise<void>>();

function lockKey(vaultRoot: string): string {
  const abs = resolve(vaultRoot);
  // Windows paths are case-insensitive: C:\Vault and c:\vault are one vault.
  return process.platform === "win32" ? abs.toLowerCase() : abs;
}

export async function withVaultWriteLock<T>(vaultRoot: string, fn: () => Promise<T>): Promise<T> {
  const key = lockKey(vaultRoot);
  const previous = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  // The chain only ever holds resolved-or-pending void promises (never
  // rejections), so one failed operation can't wedge the queue.
  const tail = previous.then(() => current);
  tails.set(key, tail);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}

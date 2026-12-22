/** Removes a leading YAML frontmatter block, so the preview shows the body only. */
export function stripFrontmatter(text: string): string {
  return text.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

/** CRLF and LF are the same text for "is this dirty?": a textarea always yields LF. */
export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** True when the editor buffer differs from the last loaded or saved text. */
export function isDirty(draft: string | null, saved: string | null): boolean {
  if (draft === null || saved === null) return false;
  return normalizeNewlines(draft) !== normalizeNewlines(saved);
}

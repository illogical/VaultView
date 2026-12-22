/**
 * File-type icons after VS Code's (Seti) colors, for the search palette
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md). Drawn by
 * components/doc/FileIcon.tsx.
 */

export type FileIconKind = "markdown" | "ts" | "react" | "json" | "lines" | "git";

export interface FileIcon {
  kind: FileIconKind;
  color: string;
  /** Text drawn in the icon ("TS"), or the label read by screen readers. */
  label: string;
}

const BLUE = "#519aba";
const ORANGE = "#e37933";
const CYAN = "#61dafb";
const YELLOW = "#cbcb41";
const GRAY = "#6d8086";

export function fileIconFor(name: string): FileIcon {
  const lower = name.toLowerCase();
  if (lower === ".gitignore" || lower === ".gitattributes" || lower === ".gitmodules" || lower === ".gitkeep") {
    return { kind: "git", color: GRAY, label: "Git" };
  }
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return { kind: "markdown", color: BLUE, label: "Markdown" };
  if (lower.endsWith(".tsx") || lower.endsWith(".jsx")) return { kind: "react", color: CYAN, label: "React" };
  if (/\.(test|spec)\.[cm]?ts$/.test(lower)) return { kind: "ts", color: ORANGE, label: "TS" };
  if (/\.[cm]?ts$/.test(lower)) return { kind: "ts", color: BLUE, label: "TS" };
  if (lower.endsWith(".json") || lower.endsWith(".jsonc")) return { kind: "json", color: YELLOW, label: "JSON" };
  return { kind: "lines", color: GRAY, label: "Text" };
}

/** A short type label for the preview pane ("Markdown", "TypeScript", …). */
export function fileTypeLabel(name: string): string {
  const icon = fileIconFor(name);
  switch (icon.kind) {
    case "markdown":
      return "Markdown";
    case "react":
      return "React (TSX)";
    case "ts":
      return icon.color === ORANGE ? "TypeScript test" : "TypeScript";
    case "json":
      return "JSON";
    case "git":
      return "Git config";
    default: {
      const ext = /\.([^.]+)$/.exec(name)?.[1];
      return ext ? ext.toUpperCase() : "Text";
    }
  }
}

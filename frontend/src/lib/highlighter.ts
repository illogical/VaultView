import type { HighlighterCore, LanguageRegistration } from "shiki/core";

/**
 * Code-block highlighting with Shiki: VS Code's own TextMate grammars and its
 * Dark+ theme, so code here looks like it does in VS Code. The core, the
 * regex engine, the theme and every grammar are dynamic imports. Vite splits
 * each into its own chunk, so a page loads only the languages it shows.
 */

type Loader = () => Promise<{ default: LanguageRegistration[] }>;

// Literal import() calls, so Vite can see and split each grammar.
const LOADERS = {
  csharp: () => import("shiki/langs/csharp.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  scss: () => import("shiki/langs/scss.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsonc: () => import("shiki/langs/jsonc.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  ini: () => import("shiki/langs/ini.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  docker: () => import("shiki/langs/docker.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  shellsession: () => import("shiki/langs/shellsession.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
} satisfies Record<string, Loader>;

export type LanguageId = keyof typeof LOADERS;

/** Fence tags (lowercased) that name a supported grammar. */
const ALIASES: Record<string, LanguageId> = {
  cs: "csharp",
  "c#": "csharp",
  csharp: "csharp",
  ts: "typescript",
  typescript: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  react: "tsx",
  js: "javascript",
  javascript: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  node: "javascript",
  jsx: "jsx",
  sh: "shellscript",
  bash: "shellscript",
  zsh: "shellscript",
  shell: "shellscript",
  shellscript: "shellscript",
  ps: "powershell",
  ps1: "powershell",
  psm1: "powershell",
  pwsh: "powershell",
  powershell: "powershell",
  py: "python",
  python: "python",
  python3: "python",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  json: "json",
  jsonc: "jsonc",
  json5: "jsonc",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  properties: "ini",
  editorconfig: "ini",
  xml: "xml",
  svg: "xml",
  csproj: "xml",
  xaml: "xml",
  sql: "sql",
  docker: "docker",
  dockerfile: "docker",
  diff: "diff",
  patch: "diff",
  console: "shellsession",
  shellsession: "shellsession",
  terminal: "shellsession",
  md: "markdown",
  markdown: "markdown",
};

/** The label a code block's header shows. */
export const LANGUAGE_LABEL: Record<LanguageId, string> = {
  csharp: "C#",
  typescript: "TypeScript",
  tsx: "TSX",
  javascript: "JavaScript",
  jsx: "JSX",
  shellscript: "Bash",
  powershell: "PowerShell",
  python: "Python",
  html: "HTML",
  css: "CSS",
  scss: "SCSS",
  json: "JSON",
  jsonc: "JSONC",
  yaml: "YAML",
  toml: "TOML",
  ini: "INI",
  xml: "XML",
  sql: "SQL",
  docker: "Dockerfile",
  diff: "Diff",
  shellsession: "Console",
  markdown: "Markdown",
};

/**
 * The grammar for a fence's info string ("ts", "ps1 title=x", "C#"), or null
 * for none or an unsupported one. Unknown code shows as plain text: there is
 * no guessing, as in VS Code's preview.
 */
export function resolveLanguage(info: string | undefined | null): LanguageId | null {
  const tag = info?.trim().split(/\s+/)[0]?.toLowerCase();
  if (!tag) return null;
  return ALIASES[tag] ?? null;
}

/** Every supported grammar named by a fence in `markdown`, for preloading. */
export function languagesIn(markdown: string): LanguageId[] {
  const found = new Set<LanguageId>();
  for (const match of markdown.matchAll(/^ {0,3}(?:`{3,}|~{3,})[ \t]*([^\s`]+)/gm)) {
    const id = resolveLanguage(match[1]);
    if (id) found.add(id);
  }
  return [...found];
}

export const THEME = "dark-plus";
/** Dark+ paints code on #1E1E1E; blocks here sit on the theme's code background (bg-base) instead (DESIGN.md §1). */
export const COLOR_REPLACEMENTS = { "#1e1e1e": "#122738" };

let core: Promise<HighlighterCore> | null = null;
const loaded = new Map<LanguageId, Promise<void>>();

function getCore(): Promise<HighlighterCore> {
  core ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]);
    return createHighlighterCore({
      themes: [import("shiki/themes/dark-plus.mjs")],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return core;
}

/** The shared highlighter, with `languages` loaded into it. Each grammar is fetched once. */
export async function loadHighlighter(languages: readonly LanguageId[]): Promise<HighlighterCore> {
  const highlighter = await getCore();
  await Promise.all(
    languages.map((id) => {
      let pending = loaded.get(id);
      if (!pending) {
        pending = LOADERS[id]().then((mod) => highlighter.loadLanguage(...mod.default));
        loaded.set(id, pending);
      }
      return pending;
    }),
  );
  return highlighter;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/**
 * A code block's inner HTML: Shiki's output when the grammar is loaded,
 * otherwise escaped plain text in the same `<pre>` shape (unknown languages,
 * and the moment before Shiki finishes loading).
 */
export function highlightCode(code: string, language: LanguageId | null, highlighter: HighlighterCore | null): string {
  if (language && highlighter?.getLoadedLanguages().includes(language)) {
    return highlighter.codeToHtml(code, { lang: language, theme: THEME, colorReplacements: COLOR_REPLACEMENTS });
  }
  return `<pre class="shiki shiki-plain" tabindex="0"><code>${escapeHtml(code)}</code></pre>`;
}

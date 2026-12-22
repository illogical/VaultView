import { Marked } from "marked";
import type { HighlighterCore } from "shiki/core";
import { LANGUAGE_LABEL, escapeHtml, highlightCode, resolveLanguage } from "./highlighter.js";

/**
 * Markdown → HTML for the preview. Fenced code becomes a `figure.code-block`:
 * a header with the language and a Copy button (wired by the preview
 * component), and the code, highlighted when `highlighter` has its grammar.
 */
export function renderMarkdown(markdown: string, highlighter: HighlighterCore | null): string {
  const marked = new Marked({
    gfm: true,
    renderer: {
      code({ text, lang }) {
        const language = resolveLanguage(lang);
        const tag = lang?.trim().split(/\s+/)[0] ?? "";
        const label = language ? LANGUAGE_LABEL[language] : tag;
        const header =
          `<figcaption class="code-block-header">` +
          `<span class="code-block-lang">${escapeHtml(label)}</span>` +
          `<button type="button" class="code-copy" data-code-copy>Copy</button>` +
          `</figcaption>`;
        return `<figure class="code-block">${header}${highlightCode(text, language, highlighter)}</figure>\n`;
      },
    },
  });
  return marked.parse(markdown, { async: false });
}

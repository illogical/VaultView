import { type MouseEvent, useMemo } from "react";
import { useHighlighter } from "../../hooks/useHighlighter.js";
import { renderMarkdown } from "../../lib/render-markdown.js";

const COPIED_MS = 1500;

/** Copy buttons are in injected HTML, so one delegated handler serves them all. */
function handleCopyClick(e: MouseEvent<HTMLDivElement>) {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-code-copy]");
  if (!button) return;
  const code = button.closest("figure")?.querySelector("pre")?.textContent ?? "";
  navigator.clipboard
    .writeText(code)
    .then(() => {
      button.textContent = "Copied";
      button.dataset.copied = "";
    })
    .catch(() => {
      button.textContent = "Copy failed";
    })
    .finally(() => {
      window.setTimeout(() => {
        button.textContent = "Copy";
        delete button.dataset.copied;
      }, COPIED_MS);
    });
}

export function MarkdownPreview({ markdown }: { markdown: string }) {
  const { highlighter, version } = useHighlighter(markdown);
  // `version` changes when more grammars finish loading, so the HTML is rebuilt with their colors.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => renderMarkdown(markdown, highlighter), [markdown, highlighter, version]);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- delegation only; the targets are real buttons
    <div
      className="markdown-preview mx-auto w-full max-w-[52rem] px-8 py-8"
      onClick={handleCopyClick}
      // eslint-disable-next-line react/no-danger -- trusted local vault content, not user-supplied HTML from the web
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

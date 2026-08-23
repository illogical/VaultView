import { useMemo } from "react";
import { Marked } from "marked";
import hljs from "highlight.js";

const marked = new Marked({
  renderer: {
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : undefined;
      const highlighted = language ? hljs.highlight(text, { language }).value : hljs.highlightAuto(text).value;
      return `<pre><code class="hljs${language ? ` language-${language}` : ""}">${highlighted}</code></pre>`;
    },
  },
});

export function MarkdownPreview({ markdown }: { markdown: string }) {
  const html = useMemo(() => marked.parse(markdown, { async: false }), [markdown]);
  // eslint-disable-next-line react/no-danger -- trusted local vault content, not user-supplied HTML from the web
  return <div className="markdown-preview prose-invert max-w-3xl px-6 py-4" dangerouslySetInnerHTML={{ __html: html }} />;
}

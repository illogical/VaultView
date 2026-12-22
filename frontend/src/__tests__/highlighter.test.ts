import { describe, expect, it } from "vitest";
import { languagesIn, loadHighlighter, resolveLanguage } from "../lib/highlighter.js";
import { renderMarkdown } from "../lib/render-markdown.js";

describe("resolveLanguage", () => {
  it.each([
    ["cs", "csharp"],
    ["C#", "csharp"],
    ["ts", "typescript"],
    ["tsx", "tsx"],
    ["react", "tsx"],
    ["jsx", "jsx"],
    ["sh", "shellscript"],
    ["bash", "shellscript"],
    ["ps1", "powershell"],
    ["pwsh", "powershell"],
    ["py", "python"],
    ["yml", "yaml"],
    ["Dockerfile", "docker"],
    ["console", "shellsession"],
    ["md", "markdown"],
    ["json5", "jsonc"],
    ["ts title=example.ts", "typescript"],
  ])("%s → %s", (tag, id) => {
    expect(resolveLanguage(tag)).toBe(id);
  });

  it("returns null for no tag or an unsupported one", () => {
    expect(resolveLanguage(undefined)).toBeNull();
    expect(resolveLanguage("  ")).toBeNull();
    expect(resolveLanguage("cobol")).toBeNull();
  });
});

describe("languagesIn", () => {
  it("collects each supported fence language once", () => {
    const md = "```ts\na\n```\n\n~~~ps1\nb\n~~~\n\n```typescript\nc\n```\n\n```\nplain\n```\n\n    ```py indented code, not a fence\n";
    expect(languagesIn(md).sort()).toEqual(["powershell", "typescript"]);
  });
});

describe("renderMarkdown code blocks", () => {
  it("renders escaped plain text with a header before Shiki is loaded", () => {
    const html = renderMarkdown("```tsx\nconst a = <div>&</div>;\n```\n", null);
    expect(html).toContain('<figure class="code-block">');
    expect(html).toContain('<span class="code-block-lang">TSX</span>');
    expect(html).toContain("data-code-copy");
    expect(html).toContain("const a = &lt;div&gt;&amp;&lt;/div&gt;;");
  });

  it("labels an unknown language with its tag and leaves it plain", () => {
    const html = renderMarkdown("```cobol\nDISPLAY 'HI'.\n```\n", null);
    expect(html).toContain('<span class="code-block-lang">cobol</span>');
    expect(html).toContain("shiki-plain");
  });

  it("colors code with Dark+ once the grammar is loaded, on the page's code background", async () => {
    const highlighter = await loadHighlighter(["csharp", "tsx"]);
    const html = renderMarkdown("```cs\npublic class A { }\n```\n\n```tsx\nconst x = <App id={1} />;\n```\n", highlighter);
    expect(html).not.toContain("shiki-plain");
    // Dark+ keyword blue, and #1E1E1E swapped for the code background #122738.
    expect(html.toLowerCase()).toContain("color:#569cd6");
    expect(html.toLowerCase()).toContain("background-color:#122738");
  });
});

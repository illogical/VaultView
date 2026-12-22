import { useEffect, useMemo, useState } from "react";
import type { HighlighterCore } from "shiki/core";
import { languagesIn, loadHighlighter } from "../lib/highlighter.js";

export interface HighlighterState {
  /** The shared Shiki highlighter; null until the first load finishes. */
  highlighter: HighlighterCore | null;
  /** Changes whenever more languages finish loading, so rendered HTML can be recomputed. */
  version: string;
}

/**
 * Loads the Shiki highlighter with every language `markdown`'s fences use.
 * Code blocks render as plain text until their grammar is in, then again with
 * colors. The previous highlighter stays in use while a newly typed fence's
 * grammar loads, so the editor's live preview doesn't flash back to plain.
 * A failed load leaves code plain.
 */
export function useHighlighter(markdown: string): HighlighterState {
  const languages = useMemo(() => languagesIn(markdown), [markdown]);
  const key = languages.join(",");
  const [state, setState] = useState<HighlighterState>({ highlighter: null, version: "" });

  useEffect(() => {
    if (languages.length === 0) return;
    let active = true;
    loadHighlighter(languages)
      .then((highlighter) => {
        if (active) setState({ highlighter, version: key });
      })
      .catch((err: unknown) => console.warn("Code highlighting is unavailable:", err));
    return () => {
      active = false;
    };
    // `key` is `languages` in comparable form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}

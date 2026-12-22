import type { KeyboardEvent } from "react";

interface EditorPaneProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** Raw markdown editor. Tab inserts two spaces. Ctrl/Cmd+S is handled by the page. */
export function EditorPane({ value, onChange, className }: EditorPaneProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    onChange(value.slice(0, start) + "  " + value.slice(end));
    // Put the caret after the inserted spaces once React has re-rendered the new value.
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + 2;
    });
  };

  return (
    <textarea
      aria-label="Markdown source"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      className={`min-h-0 w-full resize-none overflow-y-auto border-r border-gray-750 bg-[#0f1620] p-4 font-mono text-sm leading-relaxed text-gray-300 outline-none ${className ?? ""}`}
    />
  );
}

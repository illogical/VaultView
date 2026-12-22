import { fileIconFor } from "../../lib/file-icons.js";

/** A 16 px file-type icon in VS Code's colors (lib/file-icons.ts). Decorative: the row's text names the file. */
export function FileIcon({ name, className = "h-4 w-4" }: { name: string; className?: string }) {
  const icon = fileIconFor(name);
  const common = { className: `shrink-0 ${className}`, viewBox: "0 0 16 16", "aria-hidden": true, "data-icon": icon.kind } as const;
  switch (icon.kind) {
    case "markdown":
      return (
        <svg {...common} fill="none" stroke={icon.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2.5v10M3.5 8.5 8 13l4.5-4.5" />
        </svg>
      );
    case "ts":
    case "json":
      return (
        <svg {...common}>
          <text
            x="8"
            y="11.5"
            textAnchor="middle"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
            fontSize={icon.kind === "ts" ? 8 : 10}
            fill={icon.color}
          >
            {icon.kind === "ts" ? "TS" : "{}"}
          </text>
        </svg>
      );
    case "react":
      return (
        <svg {...common} fill="none" stroke={icon.color} strokeWidth={1}>
          <ellipse cx="8" cy="8" rx="6.5" ry="2.5" />
          <ellipse cx="8" cy="8" rx="6.5" ry="2.5" transform="rotate(60 8 8)" />
          <ellipse cx="8" cy="8" rx="6.5" ry="2.5" transform="rotate(120 8 8)" />
          <circle cx="8" cy="8" r="1.3" fill={icon.color} stroke="none" />
        </svg>
      );
    case "git":
      return (
        <svg {...common}>
          <path d="M8 2 14 8 8 14 2 8Z" fill={icon.color} />
        </svg>
      );
    default:
      return (
        <svg {...common} fill="none" stroke={icon.color} strokeWidth={1.5} strokeLinecap="round">
          <path d="M3 4.5h10M3 8h10M3 11.5h7" />
        </svg>
      );
  }
}

interface Props {
  /** Unified diff text from GET /api/vault/git/diff. */
  diff: string;
  /** What the two sides are, e.g. "HEAD → working tree". */
  label: string;
}

function lineClass(line: string): string {
  if (line.startsWith("+") && !line.startsWith("+++")) return "text-emerald-400";
  if (line.startsWith("-") && !line.startsWith("---")) return "text-red-400";
  if (line.startsWith("@@")) return "text-link";
  return "text-gray-400";
}

export function DiffView({ diff, label }: Props) {
  const lines = diff.split("\n");
  return (
    <div className="max-w-4xl px-6 py-4">
      <div className="mb-2 text-xs uppercase tracking-wide text-gray-500">Diff: {label}</div>
      {diff.trim() === "" ? (
        <div className="text-sm text-gray-500">No differences.</div>
      ) : (
        <pre className="overflow-x-auto rounded-lg bg-bg-base p-3 font-mono text-sm">
          {lines.map((line, i) => (
            <div key={i} className={lineClass(line)}>
              {line || " "}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}

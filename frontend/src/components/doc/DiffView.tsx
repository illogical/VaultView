interface Props {
  diff: string;
  ref: string;
}

function lineClass(line: string): string {
  if (line.startsWith("+") && !line.startsWith("+++")) return "text-emerald-400";
  if (line.startsWith("-") && !line.startsWith("---")) return "text-red-400";
  if (line.startsWith("@@")) return "text-link";
  return "text-gray-400";
}

export function DiffView({ diff, ref: gitRef }: Props) {
  const lines = diff.split("\n");
  return (
    <div className="max-w-3xl px-6 py-4">
      <div className="mb-2 text-xs uppercase tracking-wide text-gray-500">Diff vs {gitRef}</div>
      {diff.trim() === "" ? (
        <div className="text-sm text-gray-500">No differences.</div>
      ) : (
        <pre className="overflow-x-auto rounded-lg bg-bg-base p-3 text-sm">
          {lines.map((line, i) => (
            <div key={i} className={lineClass(line)}>
              {line || " "}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}

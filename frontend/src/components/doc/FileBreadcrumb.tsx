interface Props {
  segments: string[];
  onNavigate: (depth: number) => void;
}

export function FileBreadcrumb({ segments, onNavigate }: Props) {
  return (
    <nav className="flex flex-wrap items-center gap-1 px-3 py-2 text-sm text-gray-400 border-b border-gray-750">
      <button type="button" onClick={() => onNavigate(0)} className="hover:text-link">
        AgentVault
      </button>
      {segments.map((segment, i) => (
        <span key={`${segment}-${i}`} className="flex items-center gap-1">
          <span className="text-gray-600">/</span>
          <button type="button" onClick={() => onNavigate(i + 1)} className="hover:text-link">
            {segment}
          </button>
        </span>
      ))}
    </nav>
  );
}

import type { ReactNode } from "react";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h2 className="text-lg font-medium text-gray-300">{title}</h2>
      {children && <div className="max-w-md text-sm text-gray-500">{children}</div>}
    </div>
  );
}

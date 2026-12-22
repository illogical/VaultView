import type { ReactNode } from "react";

type Tone = "info" | "warn" | "error" | "success";

const TONE: Record<Tone, string> = {
  info: "border-blue-800/60 bg-blue-900/20 text-blue-300",
  warn: "border-yellow-700/60 bg-yellow-900/30 text-yellow-300",
  error: "border-red-800 bg-red-900/30 text-red-400",
  success: "border-emerald-800/60 bg-emerald-900/20 text-emerald-300",
};

export function Notice({ tone, children, role }: { tone: Tone; children: ReactNode; role?: "alert" | "status" }) {
  return (
    <div role={role ?? (tone === "error" ? "alert" : "status")} className={`rounded border px-3 py-2 text-sm ${TONE[tone]}`}>
      {children}
    </div>
  );
}

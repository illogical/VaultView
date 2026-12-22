import { readFileSync } from "node:fs";

function requireName(value: { name?: string }) {
  if (!value.name) throw new Error("name missing");
}

export function readConfig(path: string) {
  const raw = readFileSync(path, "utf8");
  const parsed = JSON.parse(raw);
  requireName(parsed);
  return parsed;
}

import { readFileSync } from "node:fs";

export function loadConfig(path: string) {
  const raw = readFileSync(path, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed.name) throw new Error("name missing");
  return parsed;
}

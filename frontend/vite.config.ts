import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// VaultView runs as one Docker instance in dev mode (docs/ARCHITECTURE.md §3):
// this dev server is the published port (17114, behind svc:vault) and proxies
// /api to the Express backend in the same container.
const backendPort = process.env["PORT"] ?? "4000";

// Host names the dev server answers to. ".ts.net" covers the tailnet service
// name without committing it; add any other names in VAULTVIEW_ALLOWED_HOSTS
// (comma-separated, in .env).
const allowedHosts = [
  "localhost",
  "127.0.0.1",
  ".ts.net",
  ...(process.env["VAULTVIEW_ALLOWED_HOSTS"] ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean),
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env["VITE_PORT"] ?? 17114),
    strictPort: true,
    // The container sets VITE_HOST=0.0.0.0 so the published port reaches it.
    host: process.env["VITE_HOST"] ?? "localhost",
    allowedHosts,
    // File events don't cross a Windows bind mount into the container, so it polls there.
    watch: process.env["VITE_USE_POLLING"] === "true" ? { usePolling: true, interval: 300 } : {},
    proxy: {
      "/api": `http://localhost:${backendPort}`,
    },
  },
});

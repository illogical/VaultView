import { existsSync } from "node:fs";
import { join } from "node:path";
import express, { type Express } from "express";
import { config } from "./config/config.service.js";
import { vaultFilesRouter } from "./routes/vault-files.js";
import { vaultGitRouter } from "./routes/vault-git.js";
import { usageRouter } from "./routes/usage.js";
import { isGitUsable } from "./services/vault-git.service.js";

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.use("/api/vault", vaultFilesRouter);
  app.use("/api/vault/git", vaultGitRouter);
  app.use("/api/usage", usageRouter);

  // "ok" only when the vault is reachable and git works against it; the
  // container healthcheck and Tailscale-side debugging both rely on this.
  app.get("/api/health", async (_req, res) => {
    const vaultReachable = existsSync(config.vaultRoot);
    const gitUsable = vaultReachable && (await isGitUsable(config.vaultRoot));
    const ok = vaultReachable && gitUsable;
    res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "degraded", vaultReachable, gitUsable });
  });

  // Unknown API routes are JSON 404s, never the SPA's index.html.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Production: serve the built frontend, with SPA fallback for client routes
  // like /view?path=… . Skipped in dev, where Vite serves the frontend.
  if (existsSync(join(config.frontendDist, "index.html"))) {
    app.use(express.static(config.frontendDist, { index: "index.html" }));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(join(config.frontendDist, "index.html"));
    });
  }

  return app;
}

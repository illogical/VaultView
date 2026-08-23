import express, { type Express } from "express";
import { vaultFilesRouter } from "./routes/vault-files.js";
import { vaultGitRouter } from "./routes/vault-git.js";

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.use("/api/vault", vaultFilesRouter);
  app.use("/api/vault/git", vaultGitRouter);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  return app;
}

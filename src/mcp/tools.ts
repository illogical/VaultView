import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { config } from "../config/config.service.js";
import {
  CreateFileInput,
  GitDiffInput,
  GitStatusInput,
  ListTreeInput,
  ReadFileInput,
  ReplaceFileInput,
} from "../schemas/vault.schemas.js";
import { createVaultFile, listTree, readVaultFile, replaceVaultFile } from "../services/vault-file.service.js";
import { getGitDiff, getGitStatus } from "../services/vault-git.service.js";

function jsonResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

/**
 * Registers VaultView's MCP tools — a 1:1 mirror of the REST routes in
 * docs/SPECIFICATION.md §4/§6, each calling the same service functions the
 * REST routes call (src/services/*.service.ts) so behavior never diverges
 * between transports.
 */
export function registerVaultTools(server: McpServer): void {
  server.registerTool(
    "vault_tree",
    {
      description: "List the AgentVault folder/file tree, optionally scoped to a subfolder.",
      inputSchema: ListTreeInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(listTree(config.vaultRoot, input.path));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "vault_read_file",
    {
      description: "Read a markdown file's parsed frontmatter and body content from AgentVault.",
      inputSchema: ReadFileInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(readVaultFile(config.vaultRoot, input.path));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "vault_create_file",
    {
      description:
        "Create a new markdown document in AgentVault. Derives created/updated dates, filename, " +
        "and target folder (00-Inbox/ unless pathOverride is given). Validates tags against a " +
        "closed controlled vocabulary and status against draft/stable/deprecated — rejects any " +
        "tag or status outside those sets rather than accepting it.",
      inputSchema: CreateFileInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(createVaultFile(config.vaultRoot, input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "vault_replace_file",
    {
      description:
        "Replace an existing AgentVault file's full content (frontmatter + body). Full-replace " +
        "only — no diff/patch editing. Re-validates frontmatter tags/status server-side, always " +
        "overwrites 'updated' with today's date, and preserves 'created' from the submitted content.",
      inputSchema: ReplaceFileInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(replaceVaultFile(config.vaultRoot, input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "vault_git_status",
    {
      description: "Get git status (clean/modified/staged/untracked) for a file or the whole vault.",
      inputSchema: GitStatusInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(await getGitStatus(config.vaultRoot, input.path));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "vault_git_diff",
    {
      description: "Get a unified diff for a file against a ref (defaults to working tree vs HEAD).",
      inputSchema: GitDiffInput.shape,
    },
    async (input) => {
      try {
        return jsonResult(await getGitDiff(config.vaultRoot, input.path, input.ref));
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}

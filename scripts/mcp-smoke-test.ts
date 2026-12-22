import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { config } from "../src/config/config.service.js";
import { createVaultViewMcpServer } from "../src/mcp/server.js";
import { createTestVault, destroyTestVault } from "../test/setup/create-test-vault.js";

async function main() {
  const vaultRoot = createTestVault();
  config.vaultRoot = vaultRoot;
  console.log(`Smoke-testing MCP tools against fixture vault: ${vaultRoot}`);

  const server = createVaultViewMcpServer();
  const client = new Client({ name: "vaultview-smoke-test", version: "0.1.0" });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const tools = await client.listTools();
  console.log(`Registered tools: ${tools.tools.map((t) => t.name).join(", ")}`);

  const samplePath = "00-Inbox/2026-01-01_sample-draft.md";

  const calls: Array<[string, Record<string, unknown>]> = [
    ["vault_tree", {}],
    ["vault_read_file", { path: samplePath }],
    [
      "vault_create_file",
      {
        type: "note",
        title: "MCP Smoke Test Doc",
        description: "Created by the MCP smoke test script.",
        tags: ["Draft", "Test"],
        body: "Created via MCP.",
        status: "draft",
        owner: "Matt / Agent",
      },
    ],
    ["vault_replace_file", {
      path: samplePath,
      content: "---\ntype: note\ntitle: Sample draft\ndescription: smoke test replace\ntags:\n  - Draft\n  - Notes\ncreated: 2026-01-01\nupdated: 2026-01-01\nstatus: draft\nowner: Matt / Agent\n---\n\nReplaced via MCP smoke test.",
    }],
    ["vault_git_status", {}],
    ["vault_git_diff", { path: samplePath }],
  ];

  const failures: string[] = [];
  for (const [name, args] of calls) {
    const result = await client.callTool({ name, arguments: args });
    const status = result.isError ? "ERROR" : "OK";
    if (result.isError) failures.push(name);
    console.log(`\n[${status}] ${name}`);
    const text = Array.isArray(result.content) ? result.content[0]?.text : undefined;
    console.log(typeof text === "string" ? text.slice(0, 500) : result);
  }

  await client.close();
  await server.close();
  destroyTestVault(vaultRoot);
  if (failures.length > 0) {
    console.error(`\nMCP smoke test FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("\nMCP smoke test complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

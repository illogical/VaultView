import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { config } from "../config/config.service.js";
import { registerVaultTools } from "./tools.js";

export function createVaultViewMcpServer(): McpServer {
  const server = new McpServer({ name: "vaultview", version: "0.1.0" });
  registerVaultTools(server);
  return server;
}

async function main() {
  config.load();
  const server = createVaultViewMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

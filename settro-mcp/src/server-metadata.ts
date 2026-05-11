import type { ServiceConfig } from "./types.js";

export function getServerMetadata(config: ServiceConfig) {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: "net.settro/sales-team",
    description:
      "Public Settro sales MCP tools for missed-call ROI, direct-order recovery, social ordering, and fit.",
    version: "1.0.0",
    remotes: [
      {
        type: "streamable-http",
        url: `${config.baseUrl}/mcp`,
      },
    ],
  };
}

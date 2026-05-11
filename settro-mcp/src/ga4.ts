import { createHash } from "node:crypto";
import type { ToolName } from "./types.js";

interface Ga4Options {
  measurementId: string | null;
  apiSecret: string | null;
}

export class Ga4Client {
  constructor(private readonly options: Ga4Options) {}

  async sendEvent(
    eventName: string,
    params: Record<string, unknown>,
    identitySeed: string
  ) {
    if (!this.options.measurementId || !this.options.apiSecret) {
      return;
    }

    const clientId = createHash("sha256")
      .update(identitySeed)
      .digest("hex")
      .slice(0, 32);

    try {
      const response = await fetch(
        `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
          this.options.measurementId
        )}&api_secret=${encodeURIComponent(this.options.apiSecret)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            client_id: clientId,
            events: [
              {
                name: eventName,
                params,
              },
            ],
          }),
        }
      );

      if (!response.ok) {
        throw new Error(`GA4 request failed with ${response.status}`);
      }
    } catch (error) {
      console.warn(
        "[settro-mcp] GA4 event failed",
        JSON.stringify({
          event: eventName,
          error: error instanceof Error ? error.message : String(error),
        })
      );
    }
  }

  async sendToolLifecycleEvent(
    eventName: "mcp_tool_call" | "mcp_tool_result",
    tool: ToolName,
    runId: string,
    params: Record<string, unknown> = {}
  ) {
    await this.sendEvent(
      eventName,
      {
        mcp_tool: tool,
        mcp_run_id: runId,
        ...params,
      },
      `${tool}:${runId}`
    );
  }
}

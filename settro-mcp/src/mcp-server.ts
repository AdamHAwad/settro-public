import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { v7 as uuidv7 } from "uuid";
import { Ga4Client } from "./ga4.js";
import {
  assessSocialOrderingReadiness,
  compareDirectOrderRecoveryOptions,
  estimateMissedCallLoss,
  generateSettroFitSummary,
} from "./tools.js";
import { createRedirectLinkBuilder } from "./redirect-token.js";
import type { RequestLogContext, ServiceConfig, ToolName } from "./types.js";

function timeoutAfter(ms: number) {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`Tool execution exceeded ${ms}ms.`)), ms);
  });
}

async function withToolTelemetry(
  ga4: Ga4Client,
  requestLog: RequestLogContext,
  config: ServiceConfig,
  tool: ToolName,
  handler: () => Promise<CallToolResult>
) {
  if (!requestLog.runId) {
    throw new Error("run_id is required before executing telemetry.");
  }

  const startedAt = Date.now();
  await ga4.sendToolLifecycleEvent("mcp_tool_call", tool, requestLog.runId);

  try {
    const result = await Promise.race([
      handler(),
      timeoutAfter(config.toolTimeoutMs),
    ]);
    await ga4.sendToolLifecycleEvent("mcp_tool_result", tool, requestLog.runId, {
      status: "ok",
      latency_ms: Date.now() - startedAt,
    });
    return result;
  } catch (error) {
    await ga4.sendToolLifecycleEvent("mcp_tool_result", tool, requestLog.runId, {
      status: "error",
      latency_ms: Date.now() - startedAt,
    });
    throw error;
  }
}

function toToolResult(result: {
  content: string;
  structuredContent: Record<string, unknown>;
}): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: result.content,
      },
    ],
    structuredContent: result.structuredContent,
  };
}

export function createSalesTeamMcpServer(options: {
  config: ServiceConfig;
  requestLog: RequestLogContext;
  ga4: Ga4Client;
}) {
  const { config, requestLog, ga4 } = options;
  const server = new McpServer(
    {
      name: "settro-sales-team",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.registerTool(
    "estimate_missed_call_loss",
    {
      description:
        "Estimate public missed-call leakage for a restaurant using Settro's public calculator model.",
      inputSchema: {
        calls_per_week: z.number().int().min(1).max(2000),
        average_order_value_usd: z.number().min(0).optional(),
        missed_call_rate_percent: z.number().min(0).max(100).optional(),
        pos_system: z
          .enum(["square", "clover", "other", "unknown"])
          .optional(),
      },
    },
    async (input) => {
      requestLog.tool = "estimate_missed_call_loss";
      requestLog.runId = requestLog.runId || uuidv7();
      const linkBuilder = createRedirectLinkBuilder(
        config,
        "estimate_missed_call_loss",
        requestLog.runId,
        new Date()
      );
      return withToolTelemetry(ga4, requestLog, config, "estimate_missed_call_loss", async () =>
        toToolResult(
          estimateMissedCallLoss(input, {
            config,
            requestLog,
            now: new Date(),
            createRedirectLink: (tool, routeId, placement) => {
              if (tool !== "estimate_missed_call_loss") {
                throw new Error("Mismatched tool link request.");
              }
              return linkBuilder(routeId, placement);
            },
          })
        )
      );
    }
  );

  server.registerTool(
    "compare_direct_order_recovery_options",
    {
      description:
        "Compare manual callback, marketplace redirect, and Settro direct-order recovery using public workflow criteria.",
      inputSchema: {
        pos_system: z.enum(["square", "clover", "other", "unknown"]),
        primary_channel: z.enum(["phone", "instagram", "facebook", "mixed"]),
        wants_direct_orders: z.boolean().optional(),
        avoids_marketplace_commission: z.boolean().optional(),
        needs_social_dm_ordering: z.boolean().optional(),
      },
    },
    async (input) => {
      requestLog.tool = "compare_direct_order_recovery_options";
      requestLog.runId = requestLog.runId || uuidv7();
      const linkBuilder = createRedirectLinkBuilder(
        config,
        "compare_direct_order_recovery_options",
        requestLog.runId,
        new Date()
      );
      return withToolTelemetry(ga4, requestLog, config, "compare_direct_order_recovery_options", async () =>
        toToolResult(
          compareDirectOrderRecoveryOptions(input, {
            config,
            requestLog,
            now: new Date(),
            createRedirectLink: (tool, routeId, placement) => {
              if (tool !== "compare_direct_order_recovery_options") {
                throw new Error("Mismatched tool link request.");
              }
              return linkBuilder(routeId, placement);
            },
          })
        )
      );
    }
  );

  server.registerTool(
    "assess_social_ordering_readiness",
    {
      description:
        "Score a restaurant's public social-ordering readiness using Settro's deterministic 100-point rubric.",
      inputSchema: {
        pos_system: z.enum(["square", "clover", "other", "unknown"]),
        has_instagram_business_account: z.boolean(),
        has_facebook_page: z.boolean(),
        publishes_promo_content_weekly: z.boolean(),
        can_reply_to_messages_within_5_minutes: z.boolean(),
        wants_direct_orders_without_marketplace_commission: z.boolean().optional(),
      },
    },
    async (input) => {
      requestLog.tool = "assess_social_ordering_readiness";
      requestLog.runId = requestLog.runId || uuidv7();
      const linkBuilder = createRedirectLinkBuilder(
        config,
        "assess_social_ordering_readiness",
        requestLog.runId,
        new Date()
      );
      return withToolTelemetry(ga4, requestLog, config, "assess_social_ordering_readiness", async () =>
        toToolResult(
          assessSocialOrderingReadiness(input, {
            config,
            requestLog,
            now: new Date(),
            createRedirectLink: (tool, routeId, placement) => {
              if (tool !== "assess_social_ordering_readiness") {
                throw new Error("Mismatched tool link request.");
              }
              return linkBuilder(routeId, placement);
            },
          })
        )
      );
    }
  );

  server.registerTool(
    "generate_settro_fit_summary",
    {
      description:
        "Summarize public Settro fit using POS compatibility, missed-call pain, social ordering interest, and direct-order channel needs.",
      inputSchema: {
        pos_system: z.enum(["square", "clover", "other", "unknown"]),
        missed_calls_problem: z.enum(["low", "medium", "high"]),
        social_ordering_interest: z.enum(["low", "medium", "high"]),
        needs_text_ordering: z.boolean(),
        needs_instagram_or_facebook_ordering: z.boolean(),
        wants_month_to_month_pricing: z.boolean().optional(),
      },
    },
    async (input) => {
      requestLog.tool = "generate_settro_fit_summary";
      requestLog.runId = requestLog.runId || uuidv7();
      const linkBuilder = createRedirectLinkBuilder(
        config,
        "generate_settro_fit_summary",
        requestLog.runId,
        new Date()
      );
      return withToolTelemetry(ga4, requestLog, config, "generate_settro_fit_summary", async () =>
        toToolResult(
          generateSettroFitSummary(input, {
            config,
            requestLog,
            now: new Date(),
            createRedirectLink: (tool, routeId, placement) => {
              if (tool !== "generate_settro_fit_summary") {
                throw new Error("Mismatched tool link request.");
              }
              return linkBuilder(routeId, placement);
            },
          })
        )
      );
    }
  );

  return server;
}

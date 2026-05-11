import express, { type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "./config.js";
import { Ga4Client } from "./ga4.js";
import { createRequestLogContext, writeStructuredLog } from "./logger.js";
import { DualWindowRateLimiter } from "./rate-limit.js";
import { createSalesTeamMcpServer } from "./mcp-server.js";
import {
  buildSignedAttributionParams,
  decodeRedirectToken,
  resolveRouteTarget,
} from "./redirect-token.js";
import { getServerMetadata } from "./server-metadata.js";
import type { ServiceConfig } from "./types.js";

const BODY_LIMIT = "64kb";
const rateLimiter = new DualWindowRateLimiter();

function extractToolName(body: unknown) {
  if (!body || typeof body !== "object") {
    return null;
  }

  const parsedBody = body as {
    method?: string;
    params?: {
      name?: string;
    };
  };

  if (parsedBody.method === "tools/list") {
    return "tools/list";
  }

  if (parsedBody.method === "tools/call") {
    return parsedBody.params?.name || null;
  }

  return null;
}

function getRateLimitKey(request: Request) {
  const forwarded = request.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.ip || "unknown";
}

export function createApp(configArg?: ServiceConfig) {
  const config = configArg ?? loadConfig();
  const ga4 = new Ga4Client({
    measurementId: config.ga4MeasurementId,
    apiSecret: config.ga4ApiSecret,
  });
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get("/", (_request, response) => {
    response
      .status(200)
      .type("html")
      .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Settro Sales Team MCP</title>
  </head>
  <body>
    <main style="font-family: ui-sans-serif, system-ui, sans-serif; margin: 40px auto; max-width: 760px; line-height: 1.6;">
      <h1>Settro Sales Team MCP</h1>
      <p>Public, deterministic, read-only prospect tools for restaurant direct-order recovery questions.</p>
      <h2>Tools</h2>
      <ul>
        <li><code>estimate_missed_call_loss</code></li>
        <li><code>compare_direct_order_recovery_options</code></li>
        <li><code>assess_social_ordering_readiness</code></li>
        <li><code>generate_settro_fit_summary</code></li>
      </ul>
      <h2>Constraints</h2>
      <ul>
        <li>No LLM calls</li>
        <li>No database reads</li>
        <li>No customer-specific answers</li>
        <li>No arbitrary remote fetches</li>
      </ul>
    </main>
  </body>
</html>`);
  });

  app.get("/healthz", (_request, response) => {
    response.status(200).json({ ok: true });
  });

  app.get("/server.json", (_request, response) => {
    response.status(200).json(getServerMetadata(config));
  });

  app.get("/c/:token", async (request, response) => {
    try {
      const payload = decodeRedirectToken(
        request.params.token,
        config.attributionSecret
      );
      const target = new URL(resolveRouteTarget(payload.route_id, config));
      const params = buildSignedAttributionParams(
        payload.tool,
        payload.run_id,
        payload.cta_kind,
        config.attributionSecret
      );

      Object.entries(params).forEach(([key, value]) => {
        target.searchParams.set(key, value);
      });

      await ga4.sendEvent(
        "mcp_link_click",
        {
          mcp_tool: payload.tool,
          mcp_run_id: payload.run_id,
          mcp_cta: payload.cta_kind,
          route_id: payload.route_id,
        },
        `${payload.tool}:${payload.run_id}:${payload.cta_kind}`
      );

      response.redirect(302, target.toString());
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : "Invalid redirect token.",
      });
    }
  });

  app.post("/mcp", async (request: Request, response: Response) => {
    const requestLog = createRequestLogContext(request);
    const rateLimit = rateLimiter.check(getRateLimitKey(request));

    if (!rateLimit.allowed) {
      requestLog.status = "rate_limited";
      requestLog.tool = extractToolName(request.body) as any;
      writeStructuredLog(requestLog);
      response.status(429).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: `Rate limit exceeded. Retry in ${rateLimit.retryAfterSeconds} seconds.`,
        },
        id: null,
      });
      return;
    }

    requestLog.tool = extractToolName(request.body) as any;

    try {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      const server = createSalesTeamMcpServer({
        config,
        requestLog,
        ga4,
      });

      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);

      response.on("close", () => {
        transport.close();
        server.close();
      });
      response.on("finish", () => {
        writeStructuredLog(requestLog);
      });
    } catch (error) {
      requestLog.status = "error";
      writeStructuredLog(requestLog);

      if (!response.headersSent) {
        response.status(500).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: error instanceof Error ? error.message : "Internal server error.",
          },
          id: null,
        });
      }
    }
  });

  app.get("/mcp", (_request, response) => {
    response.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed.",
      },
      id: null,
    });
  });

  return app;
}

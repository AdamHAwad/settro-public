import { createHash, randomUUID } from "node:crypto";
import type { Request } from "express";
import type { RequestLogContext } from "./types.js";

function hashValue(value: string | null | undefined) {
  return createHash("sha256")
    .update(String(value || ""))
    .digest("hex")
    .slice(0, 16);
}

function getClientIp(request: Request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0]?.trim() || null;
  }

  return request.ip || null;
}

export function createRequestLogContext(request: Request): RequestLogContext {
  return {
    requestId: randomUUID(),
    tool: null,
    runId: null,
    ipHash: hashValue(getClientIp(request)),
    userAgentHash: hashValue(request.get("user-agent") || null),
    startedAt: Date.now(),
    status: "ok",
  };
}

export function writeStructuredLog(context: RequestLogContext) {
  console.log(
    JSON.stringify({
      request_id: context.requestId,
      tool: context.tool,
      run_id: context.runId,
      latency_ms: Date.now() - context.startedAt,
      status: context.status,
      ip_hash: context.ipHash,
      user_agent_hash: context.userAgentHash,
    })
  );
}

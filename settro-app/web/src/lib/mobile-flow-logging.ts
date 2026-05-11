import type { NextRequest } from "next/server";
import { normalizeMobileAuthCallbackTarget } from "@/lib/auth/mobile-callback-target.mjs";

type LogLevel = "info" | "warn" | "error";

function normalizeString(value: unknown, maxLength = 160) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

export function getMobileRequestId(request: NextRequest) {
  return normalizeString(request.headers.get("x-settro-request-id"), 128);
}

export function summarizeCallbackTarget(value: unknown) {
  const normalized = normalizeMobileAuthCallbackTarget(value);
  if (!normalized) {
    return null;
  }

  try {
    const url = new URL(normalized);
    const protocol = url.protocol.replace(/:$/, "");
    return `${protocol}://${url.host}${url.pathname}`;
  } catch {
    return normalized;
  }
}

export function summarizeErrorForLogs(error: unknown) {
  const resolved = error && typeof error === "object" ? error : {};
  const typedError = resolved as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
    status?: unknown;
    digest?: unknown;
  };

  return {
    name: normalizeString(typedError.name, 120),
    message: normalizeString(typedError.message, 240),
    code: normalizeString(typedError.code, 120),
    status:
      typeof typedError.status === "number" && Number.isFinite(typedError.status)
        ? typedError.status
        : null,
    digest: normalizeString(typedError.digest, 240),
  };
}

export function buildMobileFlowLogContext(
  request: NextRequest,
  meta: Record<string, unknown> = {}
) {
  return {
    path: request.nextUrl.pathname,
    method: request.method,
    requestId: getMobileRequestId(request),
    ...meta,
  };
}

export function logMobileFlowEvent(
  event: string,
  meta: Record<string, unknown> = {},
  level: LogLevel = "info"
) {
  const payload = {
    event,
    ...meta,
  };

  if (level === "error") {
    console.error("[MobileFlow]", payload);
    return;
  }

  if (level === "warn") {
    console.warn("[MobileFlow]", payload);
    return;
  }

  console.info("[MobileFlow]", payload);
}

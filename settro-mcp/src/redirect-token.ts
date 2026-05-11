import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  RedirectTokenPayload,
  RouteDefinition,
  RouteId,
  ServiceConfig,
  ToolLink,
  ToolName,
} from "./types.js";
import { MCP_SERVER_ID } from "./types.js";
import { ROUTE_MAP } from "./public-knowledge.js";

function encodeBase64Url(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodeBase64Url(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(secret: string, value: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function buildAttributionSignatureInput(params: Record<string, string>) {
  return Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

export function encodeRedirectToken(
  payload: RedirectTokenPayload,
  secret: string
) {
  const serialized = JSON.stringify(payload);
  const encoded = encodeBase64Url(serialized);
  return `${encoded}.${sign(secret, encoded)}`;
}

export function decodeRedirectToken(
  token: string,
  secret: string,
  now = new Date()
): RedirectTokenPayload {
  const [encoded, signature] = token.split(".");

  if (!encoded || !signature) {
    throw new Error("Malformed redirect token.");
  }

  const expectedSignature = sign(secret, encoded);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    throw new Error("Invalid redirect token signature.");
  }

  const payload = JSON.parse(decodeBase64Url(encoded)) as RedirectTokenPayload;
  if (!payload?.tool || !payload.route_id || !payload.run_id) {
    throw new Error("Redirect token is missing required fields.");
  }

  if (new Date(payload.expires_at).getTime() <= now.getTime()) {
    throw new Error("Redirect token expired.");
  }

  if (!ROUTE_MAP[payload.route_id]) {
    throw new Error("Unknown redirect route.");
  }

  return payload;
}

export function resolveRouteTarget(
  routeId: RouteId,
  config: ServiceConfig
) {
  const route = ROUTE_MAP[routeId];
  if (!route) {
    throw new Error(`Unknown route: ${routeId}`);
  }

  const origin = route.target === "app" ? config.appBaseUrl : config.landingBaseUrl;
  return new URL(route.path, `${origin}/`).toString();
}

export function createRedirectLinkBuilder(
  config: ServiceConfig,
  tool: ToolName,
  runId: string,
  now: Date
) {
  return (routeId: RouteId, placement: "primary" | "secondary"): ToolLink => {
    const payload: RedirectTokenPayload = {
      tool,
      run_id: runId,
      route_id: routeId,
      cta_kind: routeId,
      issued_at: now.toISOString(),
      expires_at: new Date(
        now.getTime() + config.redirectTtlSeconds * 1000
      ).toISOString(),
    };
    const token = encodeRedirectToken(payload, config.attributionSecret);
    const route = ROUTE_MAP[routeId];

    return {
      route_id: routeId,
      cta_kind: routeId,
      placement,
      label: route.label,
      href: `${config.baseUrl}/c/${token}`,
    };
  };
}

export function buildSignedAttributionParams(
  tool: ToolName,
  runId: string,
  ctaKind: RouteId,
  secret: string
) {
  const params = {
    utm_source: "mcp",
    utm_medium: "remote_server",
    utm_campaign: `mcp_${tool}`,
    utm_content: ctaKind,
    mcp_server: MCP_SERVER_ID,
    mcp_tool: tool,
    mcp_run_id: runId,
    mcp_cta: ctaKind,
  };

  return {
    ...params,
    mcp_sig: sign(secret, buildAttributionSignatureInput(params)),
  };
}

export function verifySignedAttributionParams(
  params: Record<string, string>,
  secret: string
) {
  const signature = String(params.mcp_sig || "");
  if (!signature) {
    return false;
  }

  const { mcp_sig: _, ...signedFields } = params;
  const expected = sign(secret, buildAttributionSignatureInput(signedFields));
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

import type { ServiceConfig } from "./types.js";

const DEFAULT_PORT = 3000;
const DEFAULT_REDIRECT_TTL_SECONDS = 60 * 30;
const DEFAULT_TOOL_TIMEOUT_MS = 3_000;

function normalizeUrl(value: string | undefined, fallback: string) {
  const raw = String(value || "").trim();
  const resolved = raw || fallback;
  return resolved.replace(/\/+$/, "");
}

function parsePort(value: string | undefined) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }

  return DEFAULT_PORT;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServiceConfig {
  const attributionSecret = String(env.MCP_ATTRIBUTION_SECRET || "").trim();

  if (!attributionSecret) {
    throw new Error("MCP_ATTRIBUTION_SECRET is required.");
  }

  return {
    port: parsePort(env.PORT),
    baseUrl: normalizeUrl(env.MCP_BASE_URL, `http://localhost:${parsePort(env.PORT)}`),
    landingBaseUrl: normalizeUrl(env.SETTRO_LANDING_BASE_URL, "https://settro.net"),
    appBaseUrl: normalizeUrl(env.SETTRO_APP_BASE_URL, "https://app.settro.net"),
    attributionSecret,
    ga4MeasurementId: String(env.GA4_MEASUREMENT_ID || "").trim() || null,
    ga4ApiSecret: String(env.GA4_API_SECRET || "").trim() || null,
    toolTimeoutMs: DEFAULT_TOOL_TIMEOUT_MS,
    redirectTtlSeconds: DEFAULT_REDIRECT_TTL_SECONDS,
  };
}

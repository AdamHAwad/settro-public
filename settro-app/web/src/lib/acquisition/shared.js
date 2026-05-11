const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "mcp_server",
  "mcp_tool",
  "mcp_run_id",
  "mcp_cta",
  "mcp_sig",
];

export const ATTRIBUTION_STORAGE_KEY = "settro-acquisition-first-touch";
export const ATTRIBUTION_COOKIE_NAME = "settro_acquisition_first_touch";
export const PROSPECT_LEAD_COOKIE_NAME = "settro_prospect_lead_id";
export const MCP_SIGNUP_START_COOKIE_NAME = "settro_mcp_signup_start";
export const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const MCP_REQUIRED_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "mcp_server",
  "mcp_tool",
  "mcp_run_id",
  "mcp_cta",
  "mcp_sig",
];

/**
 * @typedef {Record<string, string>} AttributionFields
 */

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }

  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function base64ToBytes(value) {
  if (typeof Buffer !== "undefined") {
    return Uint8Array.from(Buffer.from(value, "base64"));
  }

  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function encodeBase64Url(value) {
  const encoded = bytesToBase64(new TextEncoder().encode(value));
  return encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4);
  return new TextDecoder().decode(base64ToBytes(padded));
}

function readValue(source, key) {
  if (!source) {
    return "";
  }

  if (typeof source.get === "function") {
    return normalizeString(source.get(key));
  }

  return normalizeString(source[key]);
}

export function extractAttributionFields(source) {
  /** @type {AttributionFields} */
  const fields = {};

  for (const key of ATTRIBUTION_KEYS) {
    const value = readValue(source, key);
    if (value) {
      fields[key] = value;
    }
  }

  return fields;
}

export function hasAnyAttribution(fields) {
  return Boolean(fields) && Object.keys(fields).length > 0;
}

export function hasSignedMcpShape(fields) {
  if (!hasAnyAttribution(fields)) {
    return false;
  }

  return MCP_REQUIRED_KEYS.every((key) => normalizeString(fields[key]).length > 0);
}

export function mergeFirstTouch(existingFields, incomingFields) {
  const existing = hasAnyAttribution(existingFields) ? existingFields : null;
  const incoming = hasAnyAttribution(incomingFields) ? incomingFields : null;

  if (!existing && !incoming) {
    return null;
  }

  if (!existing) {
    return incoming;
  }

  if (!incoming) {
    return existing;
  }

  const existingIsMcp = hasSignedMcpShape(existing);
  const incomingIsMcp = hasSignedMcpShape(incoming);

  if (existingIsMcp && !incomingIsMcp) {
    return existing;
  }

  if (!existingIsMcp && incomingIsMcp) {
    return incoming;
  }

  return existing;
}

export function serializeAttributionFields(fields) {
  if (!hasAnyAttribution(fields)) {
    return "";
  }

  return encodeBase64Url(JSON.stringify(fields));
}

export function deserializeAttributionFields(value) {
  const normalized = normalizeString(value);
  if (!normalized) {
    return null;
  }

  try {
    const parsed = JSON.parse(decodeBase64Url(normalized));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    return extractAttributionFields(parsed);
  } catch {
    return null;
  }
}

export function appendAttributionToUrl(url, fields) {
  const next = new URL(url);
  if (!hasAnyAttribution(fields)) {
    return next.toString();
  }

  for (const [key, value] of Object.entries(fields)) {
    next.searchParams.set(key, value);
  }

  return next.toString();
}

export function buildAcquisitionSourcePrimary(fields) {
  if (hasSignedMcpShape(fields)) {
    return "mcp";
  }

  return normalizeString(fields?.utm_source) || "direct";
}

export function buildAcquisitionSourceDetail(fields) {
  if (hasSignedMcpShape(fields)) {
    return [fields.mcp_tool, fields.mcp_cta].filter(Boolean).join(":");
  }

  return (
    normalizeString(fields?.utm_campaign) ||
    normalizeString(fields?.utm_medium) ||
    null
  );
}

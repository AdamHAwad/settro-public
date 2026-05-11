export type AttributionFields = Record<string, string>;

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
] as const;

const MCP_REQUIRED_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "mcp_server",
  "mcp_tool",
  "mcp_run_id",
  "mcp_cta",
  "mcp_sig",
] as const;

const STORAGE_KEY = "settro-acquisition-first-touch";
const COOKIE_NAME = "settro_acquisition_first_touch";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function normalizeString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readValue(
  source: URLSearchParams | Record<string, string | string[] | undefined>,
  key: string
) {
  if (source instanceof URLSearchParams) {
    return normalizeString(source.get(key));
  }

  const raw = source[key];
  return normalizeString(Array.isArray(raw) ? raw[0] : raw);
}

export function extractAttributionFields(
  source: URLSearchParams | Record<string, string | string[] | undefined>
) {
  const fields: AttributionFields = {};

  ATTRIBUTION_KEYS.forEach((key) => {
    const value = readValue(source, key);
    if (value) {
      fields[key] = value;
    }
  });

  return fields;
}

export function hasAnyAttribution(fields: AttributionFields | null | undefined) {
  return Boolean(fields && Object.keys(fields).length > 0);
}

export function hasSignedMcpShape(fields: AttributionFields | null | undefined) {
  if (!fields) {
    return false;
  }

  return MCP_REQUIRED_KEYS.every((key) => normalizeString(fields[key]).length > 0);
}

export function mergeFirstTouch(
  existingFields: AttributionFields | null,
  incomingFields: AttributionFields | null
) {
  if (!existingFields && !incomingFields) {
    return null;
  }

  if (!existingFields) {
    return incomingFields;
  }

  if (!incomingFields) {
    return existingFields;
  }

  const existingIsMcp = hasSignedMcpShape(existingFields);
  const incomingIsMcp = hasSignedMcpShape(incomingFields);

  if (existingIsMcp && !incomingIsMcp) {
    return existingFields;
  }

  if (!existingIsMcp && incomingIsMcp) {
    return incomingFields;
  }

  return existingFields;
}

function readCookieValue(name: string) {
  const prefix = `${name}=`;
  const match = document.cookie
    .split(";")
    .map((chunk) => chunk.trim())
    .find((chunk) => chunk.startsWith(prefix));

  return match ? decodeURIComponent(match.slice(prefix.length)) : "";
}

function readCookieAttribution() {
  const raw = readCookieValue(COOKIE_NAME);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as AttributionFields;
    return hasAnyAttribution(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function readStoredAttribution() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AttributionFields;
      if (hasAnyAttribution(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore malformed storage and fall back to the cookie value.
  }

  return readCookieAttribution();
}

export function persistAttribution(fields: AttributionFields) {
  if (!hasAnyAttribution(fields)) {
    return;
  }

  const serialized = JSON.stringify(fields);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${COOKIE_NAME}=${encodeURIComponent(serialized)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function buildTrackedAppHref(targetHref: string) {
  const fields = readStoredAttribution();
  const next = new URL(targetHref);

  if (!hasAnyAttribution(fields)) {
    return next.toString();
  }

  Object.entries(fields || {}).forEach(([key, value]) => {
    next.searchParams.set(key, value);
  });

  return next.toString();
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
const FALLBACK_CALLBACK_PATH = "/settings?tab=social";
const ALLOWED_CUSTOM_SCHEMES = new Set(
  [
    process.env.SETTRO_MOBILE_CALLBACK_SCHEME,
    "settrostudio",
    "settro-mobile",
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean)
);

function isAllowedProtocol(protocol: string): boolean {
  const normalized = protocol.replace(/:$/, "").toLowerCase();
  return (
    normalized === "http" ||
    normalized === "https" ||
    ALLOWED_CUSTOM_SCHEMES.has(normalized)
  );
}

export function buildWebCallbackTarget(returnTo: string): string {
  return new URL(returnTo || FALLBACK_CALLBACK_PATH, APP_URL).toString();
}

export function normalizeSocialCallbackTarget(
  value: unknown,
  fallbackReturnTo = FALLBACK_CALLBACK_PATH
): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) {
    return buildWebCallbackTarget(fallbackReturnTo);
  }

  try {
    const target = new URL(normalized);
    if (!isAllowedProtocol(target.protocol)) {
      return buildWebCallbackTarget(fallbackReturnTo);
    }
    return target.toString();
  } catch {
    return buildWebCallbackTarget(fallbackReturnTo);
  }
}

export function isNativeSocialCallbackTarget(callbackTarget: string): boolean {
  const target = new URL(callbackTarget);
  const protocol = target.protocol.replace(/:$/, "").toLowerCase();
  return protocol !== "http" && protocol !== "https";
}

export function appendCallbackTargetParams(
  callbackTarget: string,
  params: Record<string, string | null | undefined>
): string {
  const url = new URL(callbackTarget);
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") {
      url.searchParams.delete(key);
      continue;
    }
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

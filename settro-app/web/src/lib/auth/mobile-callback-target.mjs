const APP_URL_FALLBACK = "https://settro.local";
const ALLOWED_CUSTOM_SCHEMES = new Set(
  [
    process.env.SETTRO_MOBILE_CALLBACK_SCHEME,
    "settrostudio",
    "settro-mobile",
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean)
);

function isAllowedProtocol(protocol) {
  const normalized = String(protocol || "").replace(/:$/, "").toLowerCase();
  return (
    normalized === "http" ||
    normalized === "https" ||
    ALLOWED_CUSTOM_SCHEMES.has(normalized)
  );
}

export function normalizeMobileAuthCallbackTarget(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) {
    return null;
  }

  try {
    const url = new URL(normalized);
    if (!isAllowedProtocol(url.protocol)) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function buildMobileAuthBootstrapReturnTo(callbackTarget) {
  const normalized = normalizeMobileAuthCallbackTarget(callbackTarget);
  if (!normalized) {
    return null;
  }

  const url = new URL("/auth/mobile/bootstrap", APP_URL_FALLBACK);
  url.searchParams.set("callbackTarget", normalized);
  return `${url.pathname}${url.search}`;
}

export function appendMobileAuthCallbackParams(callbackTarget, params) {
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

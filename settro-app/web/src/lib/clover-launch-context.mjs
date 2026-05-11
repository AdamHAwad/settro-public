const APP_URL_FALLBACK = "https://settro.local";
const CLOVER_LAUNCH_PATH = "/clover/launch";
const CLOVER_CALLBACK_PATH = "/api/clover/callback";

const CLOVER_LAUNCH_CONTEXT_KEYS = new Set([
  "merchant_id",
  "merchantId",
  "employee_id",
  "employeeId",
  "client_id",
  "clientId",
  "code",
  "state",
  "error",
  "error_description",
  "errorDescription",
]);

const CLOVER_LAUNCH_SIGNAL_KEYS = new Set([
  "merchant_id",
  "merchantId",
  "employee_id",
  "employeeId",
  "client_id",
  "clientId",
]);

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizePathLike(value, fallbackPath) {
  const raw = normalizeString(value);
  const fallback = fallbackPath.startsWith("/") ? fallbackPath : "/";

  if (!raw || raw.startsWith("//")) {
    return fallback;
  }

  try {
    const url = new URL(raw, APP_URL_FALLBACK);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function normalizeCloverLaunchPath(value) {
  const normalized = normalizePathLike(value, CLOVER_LAUNCH_PATH);

  try {
    const url = new URL(normalized, APP_URL_FALLBACK);
    if (url.pathname !== CLOVER_LAUNCH_PATH) {
      return CLOVER_LAUNCH_PATH;
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return CLOVER_LAUNCH_PATH;
  }
}

function toEntries(searchParams) {
  if (!searchParams) {
    return [];
  }

  if (searchParams instanceof URLSearchParams) {
    return Array.from(searchParams.entries());
  }

  return Object.entries(searchParams).flatMap(([key, value]) => {
    if (Array.isArray(value)) {
      return value
        .filter((entry) => typeof entry === "string")
        .map((entry) => [key, entry]);
    }

    return typeof value === "string" ? [[key, value]] : [];
  });
}

function getSearchParamValue(searchParams, key) {
  if (!searchParams) {
    return null;
  }

  if (searchParams instanceof URLSearchParams) {
    return normalizeString(searchParams.get(key));
  }

  const rawValue = searchParams[key];
  if (Array.isArray(rawValue)) {
    return normalizeString(rawValue[0]);
  }

  return normalizeString(rawValue);
}

function hasKey(searchParams, keys) {
  return toEntries(searchParams).some(([key, value]) => keys.has(key) && normalizeString(value));
}

function appendLaunchContextFromPath(params, launchPath) {
  if (!launchPath) {
    return;
  }

  try {
    const url = new URL(launchPath, APP_URL_FALLBACK);
    for (const [key, value] of url.searchParams.entries()) {
      if (CLOVER_LAUNCH_CONTEXT_KEYS.has(key) && normalizeString(value)) {
        params.set(key, normalizeString(value));
      }
    }
  } catch {
    // Ignore malformed recovered launch paths.
  }
}

function parseWorkOSReturnState(state) {
  const rawState = normalizeString(state);
  if (!rawState) {
    return null;
  }

  const suffix = rawState.includes(".")
    ? rawState.slice(rawState.indexOf(".") + 1)
    : rawState;

  const candidates = [suffix];

  try {
    candidates.unshift(decodeURIComponent(suffix));
  } catch {
    // Ignore malformed escape sequences and fall back to the raw suffix.
  }

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Keep trying the other candidate shapes.
    }
  }

  return null;
}

export function hasCloverLaunchContext(searchParams) {
  return Boolean(
    recoverCloverLaunchPathFromReturnState(searchParams) ||
      hasKey(searchParams, CLOVER_LAUNCH_SIGNAL_KEYS)
  );
}

export function hasRawCloverLaunchContext(searchParams) {
  return hasKey(searchParams, CLOVER_LAUNCH_SIGNAL_KEYS);
}

export function buildCloverLaunchPathFromSearchParams(searchParams) {
  if (!hasCloverLaunchContext(searchParams)) {
    return null;
  }

  const params = new URLSearchParams();
  appendLaunchContextFromPath(
    params,
    recoverCloverLaunchPathFromReturnState(searchParams)
  );

  for (const [key, value] of toEntries(searchParams)) {
    if (key === "cloverLaunchPath") {
      continue;
    }

    if (normalizeString(value)) {
      params.set(key, normalizeString(value));
    }
  }

  const query = params.toString();
  return query ? `${CLOVER_LAUNCH_PATH}?${query}` : CLOVER_LAUNCH_PATH;
}

export function recoverCloverLaunchPathFromReturnState(searchParams) {
  const explicitPath = getSearchParamValue(searchParams, "cloverLaunchPath");
  if (explicitPath) {
    return normalizeCloverLaunchPath(explicitPath);
  }

  const parsedState = parseWorkOSReturnState(getSearchParamValue(searchParams, "state"));
  const stateLaunchPath =
    parsedState && typeof parsedState.cloverLaunchPath === "string"
      ? normalizeString(parsedState.cloverLaunchPath)
      : "";

  return stateLaunchPath ? normalizeCloverLaunchPath(stateLaunchPath) : null;
}

export function getCloverLaunchRescuePath({
  method,
  pathname,
  searchParams,
}) {
  if (method !== "GET") {
    return null;
  }

  if (pathname === CLOVER_LAUNCH_PATH || pathname.startsWith(CLOVER_CALLBACK_PATH)) {
    return null;
  }

  if (pathname.startsWith("/api/square/callback")) {
    return null;
  }

  if (pathname === "/clover/auth" || pathname.startsWith("/auth/")) {
    return null;
  }

  if (!hasCloverLaunchContext(searchParams)) {
    return null;
  }

  return buildCloverLaunchPathFromSearchParams(searchParams);
}

export function resolveAuthStartCloverLaunchPath(searchParams) {
  return (
    recoverCloverLaunchPathFromReturnState(searchParams) ||
    buildCloverLaunchPathFromSearchParams(searchParams)
  );
}

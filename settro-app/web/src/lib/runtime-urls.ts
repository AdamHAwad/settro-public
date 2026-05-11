function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function getAppBaseUrl(): string {
  return stripTrailingSlash(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"
  );
}

export function getBackendApiBaseUrl(): string {
  return stripTrailingSlash(
    process.env.SETTRO_API_URL ||
      process.env.NEXT_PUBLIC_BACKEND_URL ||
      process.env.BASE_URL ||
      "http://localhost:3000"
  );
}

function normalizeServiceUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return stripTrailingSlash(trimmed);
  }
  return stripTrailingSlash(`https://${trimmed}`);
}

export function getAgencyBaseUrl(): string {
  const raw =
    process.env.SETTRO_AGENCY_URL ||
    process.env.AGENCY_PUBLIC_BASE_URL ||
    process.env.RAILWAY_SERVICE__SETTRO_AGENCY_URL ||
    "";

  const normalized = normalizeServiceUrl(raw);
  if (normalized) return normalized;
  return "http://localhost:8080";
}

const WEBSITE_CRAWL_RESULT_TTL_HOURS = Math.max(
  24,
  Number(process.env.WEBSITE_CRAWL_RESULT_TTL_HOURS || 24 * 7)
);

function parseLooseJson(value: unknown) {
  if (!value) return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return null;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function normalizeWebsiteCrawlPurpose(
  value: unknown,
  fallback = "activation_assets"
) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, "_");
  return normalized || fallback;
}

export function websiteCrawlResultCutoffIso(now = Date.now()) {
  return new Date(
    now - WEBSITE_CRAWL_RESULT_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();
}

export function serializeWebsiteCrawlJob(
  job: Record<string, unknown> | null | undefined
) {
  if (!job) return null;

  const diagnostics = parseLooseJson(job.diagnostics_json) || {};
  const progress =
    diagnostics &&
    typeof diagnostics === "object" &&
    "progress" in diagnostics
      ? (diagnostics as Record<string, unknown>).progress ?? null
      : null;
  const result = parseLooseJson(job.result_json) || null;

  const base = {
    jobId: job.id,
    status: job.status,
    startedAt: job.started_at || null,
    errorCode: job.error_code || null,
    errorMessage: job.error_message || null,
    diagnostics,
  };

  const payload =
    result && typeof result === "object"
      ? {
          ...base,
          ...(result as Record<string, unknown>),
        }
      : { ...base };

  if (job.status !== "succeeded") {
    return {
      ...payload,
      progress,
    };
  }

  return payload;
}

const TERMINAL_STATUSES = new Set([
  "succeeded",
  "failed",
  "cancelled",
  "timed_out",
]);

class WebsiteCrawlRateLimitError extends Error {
  retryAfterMs: number;

  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.name = "WebsiteCrawlRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

function normalizeWebsiteUrl(value: string): string {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort);
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json().catch(() => ({}))) as T;
}

function countFoodCandidates(payload: Record<string, unknown>) {
  const directCandidates = Array.isArray(payload?.food_image_candidates)
    ? payload.food_image_candidates
    : [];
  if (directCandidates.length > 0) {
    return directCandidates.length;
  }

  const brandData =
    payload?.brandData &&
    typeof payload.brandData === "object" &&
    !Array.isArray(payload.brandData)
      ? (payload.brandData as Record<string, unknown>)
      : null;
  const activation =
    brandData?.activation &&
    typeof brandData.activation === "object" &&
    !Array.isArray(brandData.activation)
      ? (brandData.activation as Record<string, unknown>)
      : null;

  return Array.isArray(activation?.food_image_candidates)
    ? activation.food_image_candidates.length
    : 0;
}

function shouldReturnEarlyForOnboarding(
  payload: Record<string, unknown>,
  minimumFoodCandidateCount?: number
) {
  const threshold = Math.max(0, Number(minimumFoodCandidateCount || 0));
  if (threshold === 0) {
    return false;
  }

  const status = String(payload?.status || "").trim().toLowerCase();
  if (status !== "running") {
    return false;
  }

  return countFoodCandidates(payload) >= threshold;
}

function parseRetryAfterMs(
  response: Response,
  payload: { retryAfter?: number } | null | undefined,
  fallbackMs: number
) {
  const payloadRetryAfterSeconds = Number(payload?.retryAfter || 0);
  if (Number.isFinite(payloadRetryAfterSeconds) && payloadRetryAfterSeconds > 0) {
    return payloadRetryAfterSeconds * 1000;
  }

  const headerValue = response.headers.get("Retry-After");
  const headerSeconds = Number(headerValue || 0);
  if (Number.isFinite(headerSeconds) && headerSeconds > 0) {
    return headerSeconds * 1000;
  }

  return fallbackMs;
}

export async function startWebsiteCrawlJob(input: {
  restaurantId: string;
  websiteUrl: string;
  purpose?: string;
  force?: boolean;
}) {
  const response = await fetch("/api/onboarding/website-crawl/start", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      restaurantId: input.restaurantId,
      websiteUrl: normalizeWebsiteUrl(input.websiteUrl),
      purpose: input.purpose,
      force: input.force,
    }),
  });

  const payload = await readJson<{
    jobId?: string;
    status?: string;
    pollAfterMs?: number;
    error?: string;
  }>(response);

  if (!response.ok || !payload?.jobId) {
    throw new Error(payload?.error || "Failed to start website crawl.");
  }

  return {
    jobId: String(payload.jobId),
    status: String(payload.status || "queued"),
    pollAfterMs: Number(payload.pollAfterMs || 1500),
  };
}

export async function getWebsiteCrawlStatus(jobId: string) {
  const response = await fetch(
    `/api/onboarding/website-crawl/status/${encodeURIComponent(jobId)}`,
    {
      method: "GET",
      cache: "no-store",
    }
  );

  const payload = await readJson<Record<string, unknown> & { error?: string }>(
    response
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw new WebsiteCrawlRateLimitError(
        payload?.error || "Too Many Requests",
        parseRetryAfterMs(
          response,
          payload as { retryAfter?: number } | undefined,
          5000
        )
      );
    }

    throw new Error(payload?.error || "Failed to load website crawl status.");
  }

  return payload;
}

export async function getLatestWebsiteCrawl(input: {
  restaurantId: string;
  purpose?: string;
}) {
  const searchParams = new URLSearchParams({
    restaurantId: input.restaurantId,
    purpose: input.purpose || "activation_assets",
  });

  const response = await fetch(
    `/api/onboarding/website-crawl/latest?${searchParams.toString()}`,
    {
      method: "GET",
      cache: "no-store",
    }
  );

  const payload = await readJson<Record<string, unknown> & { error?: string }>(
    response
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(payload?.error || "Failed to load latest website crawl.");
  }

  return payload;
}

export async function waitForWebsiteCrawlResult(input: {
  jobId: string;
  initialPollAfterMs?: number;
  minimumFoodCandidateCount?: number;
  signal?: AbortSignal;
}) {
  let pollAfterMs = Math.max(500, Number(input.initialPollAfterMs || 1500));

  while (true) {
    let payload: Record<string, unknown>;
    try {
      payload = await getWebsiteCrawlStatus(input.jobId);
    } catch (error) {
      if (error instanceof WebsiteCrawlRateLimitError) {
        await delay(error.retryAfterMs, input.signal);
        pollAfterMs = Math.max(pollAfterMs, error.retryAfterMs);
        continue;
      }
      throw error;
    }

    const status = String(payload?.status || "").trim().toLowerCase();
    if (
      shouldReturnEarlyForOnboarding(
        payload,
        input.minimumFoodCandidateCount
      )
    ) {
      return payload;
    }
    if (TERMINAL_STATUSES.has(status)) {
      return payload;
    }
    await delay(pollAfterMs, input.signal);
    pollAfterMs = Math.min(10_000, Math.max(1_500, pollAfterMs * 2));
  }
}

export async function runWebsiteCrawlJob(input: {
  restaurantId: string;
  websiteUrl: string;
  purpose?: string;
  force?: boolean;
  minimumFoodCandidateCount?: number;
  signal?: AbortSignal;
}) {
  const started = await startWebsiteCrawlJob(input);
  return waitForWebsiteCrawlResult({
    jobId: started.jobId,
    initialPollAfterMs: started.pollAfterMs,
    minimumFoodCandidateCount: input.minimumFoodCandidateCount,
    signal: input.signal,
  });
}

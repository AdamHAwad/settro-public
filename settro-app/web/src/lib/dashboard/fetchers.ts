export interface FetchJsonError extends Error {
  status: number;
  code?: string;
  details?: unknown;
}

interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
}

function toFetchJsonError(
  message: string,
  status: number,
  details?: unknown,
  code?: string
): FetchJsonError {
  const error = new Error(message) as FetchJsonError;
  error.status = status;
  error.details = details;
  error.code = code;
  return error;
}

function combineAbortSignals(
  signals: Array<AbortSignal | null | undefined>
): AbortSignal | undefined {
  const filtered = signals.filter(Boolean) as AbortSignal[];
  if (filtered.length === 0) return undefined;
  if (filtered.length === 1) return filtered[0];

  const controller = new AbortController();
  const onAbort = (event: Event) => {
    const target = event.target as AbortSignal | null;
    controller.abort(target?.reason);
  };

  for (const signal of filtered) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  }

  return controller.signal;
}

export async function fetchJson<T>(input: string, options: FetchJsonOptions = {}): Promise<T> {
  const { timeoutMs = 10_000, headers, signal, ...init } = options;
  const timeoutController = new AbortController();
  const timeoutId = globalThis.setTimeout(() => {
    timeoutController.abort("request_timeout");
  }, timeoutMs);

  try {
    const response = await fetch(input, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(headers || {}),
      },
      signal: combineAbortSignals([signal, timeoutController.signal]),
    });

    const contentType = response.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    const payload = isJson
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "");

    if (!response.ok) {
      const fallbackMessage = `Request failed with status ${response.status}`;
      const errorMessage =
        (typeof payload === "object" && payload && "error" in payload && String(payload.error)) ||
        (typeof payload === "string" && payload.trim()) ||
        fallbackMessage;
      const errorCode =
        typeof payload === "object" && payload && "code" in payload
          ? String(payload.code)
          : undefined;
      throw toFetchJsonError(errorMessage, response.status, payload, errorCode);
    }

    return payload as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw toFetchJsonError("Request timed out", 408, null, "request_timeout");
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export function getFetchErrorMessage(
  error: unknown,
  fallback = "Something went wrong"
): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message || fallback);
  }
  return fallback;
}

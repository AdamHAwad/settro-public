const REPLICATE_API_BASE_URL = 'https://api.replicate.com/v1';
const DEFAULT_POLL_INTERVAL_MS = 1200;
const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
const DEFAULT_MAX_RETRY_COUNT = 1;

const TERMINAL_STATUSES = new Set([
  'succeeded',
  'successful',
  'failed',
  'canceled',
  'cancelled',
]);

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeErrorMessage(payload, fallback) {
  if (!payload || typeof payload !== 'object') {
    return fallback;
  }

  const detail = String(payload.detail || payload.error || payload.message || '').trim();
  if (detail) return detail;
  return fallback;
}

function getPredictionStatus(prediction) {
  return String(prediction?.status || '').trim().toLowerCase();
}

function isTerminalStatus(status) {
  return TERMINAL_STATUSES.has(String(status || '').trim().toLowerCase());
}

function isRetryableStatus(statusCode) {
  return statusCode === 429 || statusCode >= 500;
}

export function isRetryableReplicateError(error) {
  if (!error) return false;
  if (error?.name === 'AbortError') return true;
  const code = Number.parseInt(String(error?.statusCode || ''), 10);
  if (Number.isFinite(code) && isRetryableStatus(code)) return true;
  return false;
}

function ensureReplicateApiToken(apiToken) {
  const token = String(apiToken || '').trim();
  if (!token) {
    throw new Error('Replicate API token is not configured');
  }
  return token;
}

function parseModelParts(model) {
  const value = String(model || '').trim();
  const parts = value.split('/').map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`Invalid Replicate model identifier: ${value || '<empty>'}`);
  }
  return {
    owner: parts[0],
    name: parts[1],
  };
}

async function fetchJsonWithTimeout(url, init, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });

    const text = await response.text().catch(() => '');
    const json = text ? safeJsonParse(text) : null;

    return {
      response,
      json,
      text,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function safeJsonParse(value) {
  try {
    return JSON.parse(String(value || '').trim());
  } catch {
    return null;
  }
}

function buildReplicateHttpError({ response, json, text, fallback }) {
  const detail = normalizeErrorMessage(json, text || fallback);
  const error = new Error(detail || fallback);
  error.statusCode = response?.status ?? null;
  error.responseBody = json;
  return error;
}

export async function createPrediction({
  version,
  input,
  apiToken,
  waitSeconds,
  cancelAfter,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const versionId = String(version || '').trim();
  if (!versionId) {
    throw new Error('Replicate prediction version is required');
  }

  const bearer = ensureReplicateApiToken(apiToken);
  const wait = parsePositiveInt(waitSeconds, 20);
  const headers = {
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Prefer: `wait=${wait}`,
  };

  if (cancelAfter) {
    headers['Cancel-After'] = String(cancelAfter).trim();
  }

  const { response, json, text } = await fetchJsonWithTimeout(
    `${REPLICATE_API_BASE_URL}/predictions`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        version: versionId,
        input,
      }),
    },
    requestTimeoutMs,
    fetchImpl
  );

  if (!response.ok) {
    throw buildReplicateHttpError({
      response,
      json,
      text,
      fallback: `Replicate prediction creation failed (${response.status})`,
    });
  }

  return json;
}

export async function getPrediction({
  predictionId,
  apiToken,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const safePredictionId = String(predictionId || '').trim();
  if (!safePredictionId) {
    throw new Error('Replicate prediction id is required');
  }

  const bearer = ensureReplicateApiToken(apiToken);
  const { response, json, text } = await fetchJsonWithTimeout(
    `${REPLICATE_API_BASE_URL}/predictions/${encodeURIComponent(safePredictionId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
    },
    requestTimeoutMs,
    fetchImpl
  );

  if (!response.ok) {
    throw buildReplicateHttpError({
      response,
      json,
      text,
      fallback: `Replicate prediction polling failed (${response.status})`,
    });
  }

  return json;
}

export async function cancelPrediction({
  predictionId,
  apiToken,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const safePredictionId = String(predictionId || '').trim();
  if (!safePredictionId) {
    throw new Error('Replicate prediction id is required');
  }

  const bearer = ensureReplicateApiToken(apiToken);
  const { response, json, text } = await fetchJsonWithTimeout(
    `${REPLICATE_API_BASE_URL}/predictions/${encodeURIComponent(safePredictionId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
    },
    requestTimeoutMs,
    fetchImpl
  );

  if (!response.ok) {
    throw buildReplicateHttpError({
      response,
      json,
      text,
      fallback: `Replicate prediction cancel failed (${response.status})`,
    });
  }

  return json;
}

export async function pollReplicatePredictionIfNeeded({
  prediction,
  apiToken,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  stageTimeoutMs,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const status = getPredictionStatus(prediction);
  if (isTerminalStatus(status)) {
    return prediction;
  }

  const getUrl = String(prediction?.urls?.get || '').trim();
  if (!getUrl) {
    throw new Error('Replicate prediction response did not include a status URL');
  }

  const timeoutAt = Date.now() + stageTimeoutMs;
  const bearer = ensureReplicateApiToken(apiToken);

  let current = prediction;
  while (Date.now() < timeoutAt) {
    await sleep(pollIntervalMs);
    const predictionId = String(current?.id || '').trim();
    current = predictionId
      ? await getPrediction({
        predictionId,
        apiToken: bearer,
        requestTimeoutMs,
        fetchImpl,
      })
      : (() => {
        const error = new Error('Replicate prediction response did not include an id');
        error.statusCode = 500;
        throw error;
      })();
    const currentStatus = getPredictionStatus(current);
    if (isTerminalStatus(currentStatus)) {
      return current;
    }
  }

  throw new Error('Replicate prediction timed out while polling');
}

export async function runReplicatePredictionSync({
  modelOwner,
  modelName,
  version,
  input,
  apiToken,
  waitSeconds,
  cancelAfter,
  stageTimeoutMs,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRY_COUNT,
  fetchImpl = fetch,
}) {
  const owner = String(modelOwner || '').trim();
  const name = String(modelName || '').trim();
  const versionId = String(version || '').trim();
  if (!owner || !name) {
    throw new Error('Replicate model owner/name is required');
  }
  if (!versionId) {
    throw new Error(`Replicate version is required for ${owner}/${name}`);
  }

  const bearer = ensureReplicateApiToken(apiToken);
  const wait = parsePositiveInt(waitSeconds, 20);
  const retries = Number.isFinite(Number(maxRetries)) ? Math.max(0, Number(maxRetries)) : DEFAULT_MAX_RETRY_COUNT;

  // For version-pinned executions, Replicate expects POST /v1/predictions
  // with { version, input }. Model-scoped endpoints reject "version".
  const requestUrl = `${REPLICATE_API_BASE_URL}/predictions`;

  let attempt = 0;
  let lastError = null;
  while (attempt <= retries) {
    try {
      const json = await createPrediction({
        version: versionId,
        input,
        apiToken: bearer,
        waitSeconds: wait,
        cancelAfter,
        requestTimeoutMs,
        fetchImpl,
      });

      return await pollReplicatePredictionIfNeeded({
        prediction: json,
        apiToken: bearer,
        pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
        stageTimeoutMs,
        requestTimeoutMs,
        fetchImpl,
      });
    } catch (error) {
      lastError = error;
      const shouldRetry = attempt < retries && isRetryableReplicateError(error);
      if (!shouldRetry) {
        break;
      }
      await sleep(350 * (attempt + 1));
      attempt += 1;
    }
  }

  const message = String(lastError?.message || lastError || 'unknown replicate error');
  const wrapped = new Error(message);
  if (lastError?.statusCode) {
    wrapped.statusCode = lastError.statusCode;
  }
  throw wrapped;
}

function ensureHttpUrl(rawUrl) {
  const parsed = new URL(String(rawUrl || '').trim());
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Replicate output URL must be HTTP/HTTPS');
  }
  return parsed.toString();
}

export function extractReplicateOutputUri(output) {
  if (!output) return null;
  if (typeof output === 'string') return output;
  if (Array.isArray(output)) {
    const firstString = output.find((entry) => typeof entry === 'string' && entry.trim());
    return firstString || null;
  }
  if (typeof output === 'object') {
    const direct = String(output.url || output.uri || '').trim();
    if (direct) return direct;
  }
  return null;
}

export async function downloadReplicateOutputUri({
  outputUri,
  maxOutputBytes,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const safeOutputUri = ensureHttpUrl(outputUri);
  const maxBytes = parsePositiveInt(maxOutputBytes, 5 * 1024 * 1024);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetchImpl(safeOutputUri, {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Failed to download Replicate output (${response.status})`);
    }

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      throw new Error('Replicate output is not an image');
    }

    const contentLength = Number.parseInt(String(response.headers.get('content-length') || ''), 10);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error('Replicate output exceeds size limit');
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer.length) {
      throw new Error('Replicate output is empty');
    }
    if (buffer.length > maxBytes) {
      throw new Error('Replicate output exceeds size limit');
    }

    return {
      buffer,
      contentType,
      outputUri: safeOutputUri,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function getReplicatePipelineConfig() {
  const upscalerModel = parseModelParts(process.env.REPLICATE_UPSCALER_MODEL || 'google/upscaler');

  return {
    apiToken: String(process.env.REPLICATE_API_TOKEN || '').trim(),
    upscalerModel,
    upscalerVersion: String(process.env.REPLICATE_UPSCALER_VERSION || 'd2a2bb56bfb9b0a333b0b887ad79923a4bf808a9d2a3ae1a902af95d414c4b4a').trim(),
    waitSeconds: parsePositiveInt(process.env.REPLICATE_PREDICTION_WAIT_SECONDS, 20),
    cancelAfter: String(process.env.REPLICATE_CANCEL_AFTER || '45s').trim(),
    stageTimeoutMs: parsePositiveInt(process.env.REPLICATE_STAGE_TIMEOUT_MS, 25000),
    maxInputBytes: parsePositiveInt(process.env.REPLICATE_MAX_INPUT_BYTES, 5 * 1024 * 1024),
    maxOutputBytes: parsePositiveInt(process.env.REPLICATE_MAX_OUTPUT_BYTES, 5 * 1024 * 1024),
    upscaleFactor: String(process.env.REPLICATE_UPSCALE_FACTOR || 'x2').trim() || 'x2',
    compressionQuality: parsePositiveInt(process.env.REPLICATE_COMPRESSION_QUALITY, 80),
  };
}

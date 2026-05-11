import logger from '../../lib/logger.js';

const ATLASCLOUD_API_BASE = 'https://api.atlascloud.ai';
const CANONICAL_ATLAS_MODEL_ALIAS = 'seedance_latest';
const CANONICAL_ATLAS_MODEL_ID = 'bytedance/seedance-2.0/image-to-video';
const ATLAS_PROVIDER_NAME = 'atlas_sedeo';
const ATLASCLOUD_ACCOUNT_ID_ENV_VAR = 'ATLASCLOUD_ACCOUNT_ID';
const ATLAS_DRY_RUN_ENV_VAR = 'STUDIO_ATLAS_DRY_RUN';
const ATLAS_DRY_RUN_LOG_TAG = 'ATLAS_SEDEO_DRY_RUN';
const MAX_LOG_PREVIEW_CHARS = 2000;

const DEFAULT_CAPABILITIES = Object.freeze({
  supportsAspectRatio: true,
  supportsNegativePrompt: false,
  supportsMultiShots: false,
  requiresMode: false,
  maxDurationSeconds: 15,
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function resolveDeadlineAt({ deadlineAt = null, timeoutMs = null } = {}) {
  if (Number.isFinite(deadlineAt) && deadlineAt > 0) {
    return deadlineAt;
  }

  const normalizedTimeoutMs = normalizePositiveInteger(timeoutMs, 0);
  if (normalizedTimeoutMs <= 0) {
    return null;
  }

  return Date.now() + normalizedTimeoutMs;
}

function getRemainingTimeMs(deadlineAt) {
  if (!Number.isFinite(deadlineAt) || deadlineAt <= 0) {
    return Number.POSITIVE_INFINITY;
  }

  return Math.max(0, deadlineAt - Date.now());
}

function isRetryableStatusCode(statusCode) {
  const numeric = Number.parseInt(String(statusCode ?? ''), 10);
  return numeric === 408 || numeric === 425 || numeric === 429 || numeric >= 500;
}

function normalizeAtlasErrorCode(code, fallback = 'provider_error') {
  if (code == null || code === '') return fallback;
  return `atlas_${String(code)}`;
}

function normalizeAtlasModelAlias(modelAlias) {
  const normalized = String(modelAlias || '').trim().toLowerCase();
  if (normalized === 'kling_latest' || normalized === 'seedance_latest') {
    return CANONICAL_ATLAS_MODEL_ALIAS;
  }
  return CANONICAL_ATLAS_MODEL_ALIAS;
}

function looksLikeJwt(value) {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(String(value || '').trim());
}

function normalizeAtlasAuthToken(authToken, accountId = '') {
  const normalizedToken = String(authToken || '').trim().replace(/^bearer\s+/i, '');
  if (!normalizedToken) {
    return '';
  }

  if (String(accountId || '').trim()) {
    return normalizedToken;
  }

  if (normalizedToken.toLowerCase().startsWith('apikey-') || looksLikeJwt(normalizedToken)) {
    return normalizedToken;
  }

  return `apikey-${normalizedToken}`;
}

function extractUploadFilename(sourceUrl, contentType) {
  try {
    const parsed = new URL(String(sourceUrl || ''));
    const basename = parsed.pathname.split('/').filter(Boolean).pop();
    if (basename) {
      return basename;
    }
  } catch {
    // Fall through to the content-type fallback below.
  }

  const normalizedType = String(contentType || '').trim().toLowerCase();
  if (normalizedType.includes('png')) return 'input.png';
  if (normalizedType.includes('webp')) return 'input.webp';
  return 'input.jpg';
}

function extractFirstOutputUrl(outputs = []) {
  const values = Array.isArray(outputs) ? outputs : [];
  const firstVideo = values.find((value) => /\.mp4(?:$|\?)/i.test(String(value || '')));
  const firstNonEmpty = firstVideo || values.find((value) => typeof value === 'string' && value.trim());
  return firstNonEmpty ? String(firstNonEmpty).trim() : null;
}

function truncateForLog(value, maxLength = MAX_LOG_PREVIEW_CHARS) {
  const normalized = String(value ?? '');
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength)}...(truncated)`;
}

function isAtlasDryRunEnabled() {
  return process.env[ATLAS_DRY_RUN_ENV_VAR] === 'true';
}

function listObjectKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  return Object.keys(value).sort();
}

function extractTaskPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {};
  }

  if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    return body.data;
  }

  return body;
}

function extractTaskResponseCode(body, responseStatus) {
  const parsed = Number.parseInt(String(body?.code ?? responseStatus ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : responseStatus;
}

function extractTaskId(body) {
  const payload = extractTaskPayload(body);
  return String(payload?.id || '').trim();
}

function extractTaskStatus(body) {
  const payload = extractTaskPayload(body);
  return String(payload?.status || '').trim().toLowerCase();
}

function extractTaskOutputs(body) {
  const payload = extractTaskPayload(body);
  return Array.isArray(payload?.outputs) ? payload.outputs : [];
}

function extractTaskErrorMessage(body) {
  const payload = extractTaskPayload(body);
  const value = payload?.error || body?.error || body?.message || '';
  return String(value).trim();
}

function extractTaskErrorCode(body, fallback) {
  const payload = extractTaskPayload(body);
  return payload?.error_code || body?.error_code || body?.code || fallback;
}

function extractUploadedAssetUrl(body) {
  return String(
    body?.url ||
    body?.download_url ||
    body?.data?.url ||
    body?.data?.download_url ||
    ''
  ).trim();
}

async function readJsonResponse(response) {
  if (typeof response?.text === 'function') {
    const rawText = await response.text().catch(() => '');
    const trimmed = String(rawText || '').trim();
    if (!trimmed) {
      return { body: {}, rawText: '', parseError: null };
    }

    try {
      return {
        body: JSON.parse(trimmed),
        rawText: trimmed,
        parseError: null,
      };
    } catch (error) {
      return {
        body: {},
        rawText: trimmed,
        parseError: error?.message || 'Failed to parse JSON response body',
      };
    }
  }

  if (typeof response?.json === 'function') {
    const body = await response.json().catch(() => ({}));
    return { body, rawText: '', parseError: null };
  }

  return { body: {}, rawText: '', parseError: null };
}

function buildAtlasResponseLogMeta({
  phase,
  response,
  body,
  rawText = '',
  parseError = null,
  extra = {},
}) {
  const payload = extractTaskPayload(body);
  const outputs = extractTaskOutputs(body);
  const taskId = extractTaskId(body) || null;
  const taskStatus = extractTaskStatus(body) || null;

  const meta = {
    phase,
    httpStatus: response?.status ?? null,
    httpOk: Boolean(response?.ok),
    responseCode: extractTaskResponseCode(body, response?.status),
    topLevelMessage: String(body?.message || '').trim() || null,
    topLevelKeys: listObjectKeys(body),
    payloadKeys: listObjectKeys(payload),
    taskId,
    taskStatus,
    outputsCount: outputs.length,
    providerErrorCode: extractTaskErrorCode(body, response?.status ?? null),
    providerErrorMessage: extractTaskErrorMessage(body) || null,
    parseError: parseError || null,
    ...extra,
  };

  if (rawText) {
    meta.rawBodyPreview = truncateForLog(rawText);
  }

  return meta;
}

export class RetryableProviderError extends Error {
  constructor(message, code = 'provider_retryable') {
    super(message);
    this.name = 'RetryableProviderError';
    this.code = code;
    this.retryable = true;
  }
}

export class NonRetryableProviderError extends Error {
  constructor(message, code = 'provider_non_retryable') {
    super(message);
    this.name = 'NonRetryableProviderError';
    this.code = code;
    this.retryable = false;
  }
}

export class AtlasSedeoVideoProvider {
  constructor(options = {}) {
    this.providerName = ATLAS_PROVIDER_NAME;
    this.accountId = String(options.accountId || process.env[ATLASCLOUD_ACCOUNT_ID_ENV_VAR] || '').trim();
    this.authToken = normalizeAtlasAuthToken(
      options.authToken || process.env.ATLASCLOUD_AUTH_TOKEN,
      this.accountId
    );
    this.baseUrl = options.baseUrl || ATLASCLOUD_API_BASE;
    this.timeoutMs = normalizePositiveInteger(process.env.STUDIO_PROVIDER_TIMEOUT_MS, 45000);
    this.logger = options.logger || logger;

    if (!this.authToken) {
      throw new NonRetryableProviderError('ATLASCLOUD_AUTH_TOKEN is not configured', 'missing_provider_key');
    }
  }

  getModelCapabilities() {
    return { ...DEFAULT_CAPABILITIES };
  }

  resolveModelCandidates(modelAlias) {
    return [CANONICAL_ATLAS_MODEL_ID];
  }

  resolveModel(modelAlias) {
    return {
      modelAlias: normalizeAtlasModelAlias(modelAlias),
      resolvedModelId: CANONICAL_ATLAS_MODEL_ID,
      capabilities: this.getModelCapabilities(CANONICAL_ATLAS_MODEL_ID),
    };
  }

  resolveModelCandidatesForRequest(_modelAlias, options = {}) {
    const requestedDuration = Number.parseFloat(String(options.durationSeconds ?? '9'));
    const requiredCapabilities = options.requiredCapabilities || {};
    const strictCapabilities = Boolean(options.strictCapabilities);

    if (
      (Number.isFinite(requestedDuration) && requestedDuration > DEFAULT_CAPABILITIES.maxDurationSeconds) ||
      requiredCapabilities.supportsNegativePrompt ||
      requiredCapabilities.supportsMultiShots
    ) {
      return strictCapabilities ? [] : [CANONICAL_ATLAS_MODEL_ID];
    }

    return [CANONICAL_ATLAS_MODEL_ID];
  }

  buildCreateTaskPayload({
    modelAlias,
    prompt,
    uploadedInputUrl,
    durationSeconds = 9,
    resolution = '720p',
    aspectRatio = '9:16',
    generateAudio = true,
    resolvedModelId = CANONICAL_ATLAS_MODEL_ID,
  }) {
    const normalizedPrompt = String(prompt || '').replace(/\s+/g, ' ').trim();
    if (!normalizedPrompt) {
      throw new NonRetryableProviderError('Prompt is required for generation', 'missing_prompt');
    }

    const normalizedInputUrl = String(uploadedInputUrl || '').trim();
    if (!normalizedInputUrl) {
      throw new NonRetryableProviderError('Uploaded Atlas input URL is required', 'missing_input_image');
    }

    return {
      modelAlias: normalizeAtlasModelAlias(modelAlias),
      resolvedModelId,
      capabilities: this.getModelCapabilities(resolvedModelId),
      requestBody: {
        model: resolvedModelId,
        image: normalizedInputUrl,
        prompt: normalizedPrompt,
        resolution: String(resolution || '720p').trim() || '720p',
        ratio: String(aspectRatio || '9:16'),
        duration: Math.max(4, Math.min(15, Math.round(Number(durationSeconds) || 9))),
        generate_audio: Boolean(generateAudio),
        watermark: false,
        return_last_frame: false,
      },
    };
  }

  async fetchWithTimeout(url, options = {}, timeoutMsOverride = null) {
    const requestTimeoutMs = normalizePositiveInteger(timeoutMsOverride, this.timeoutMs);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);
    const { includeAuth = true, headers: optionHeaders = {}, ...fetchOptions } = options;
    const headers = {
      ...(includeAuth
        ? {
          Authorization: `Bearer ${this.authToken}`,
          ...(this.accountId ? { 'X-Account-ID': this.accountId } : {}),
        }
        : {}),
      ...optionHeaders,
    };

    try {
      return await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
        headers,
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  normalizeError(error) {
    if (!error) {
      return { code: 'unknown_error', message: 'Unknown provider error', retryable: false };
    }

    if (typeof error === 'object' && error.retryable !== undefined) {
      return {
        code: error.code || 'provider_error',
        message: error.message || 'Provider error',
        retryable: Boolean(error.retryable),
      };
    }

    return {
      code: 'provider_error',
      message: error.message || String(error),
      retryable: false,
    };
  }

  async downloadInputAsset(inputImageUrl, deadlineAt = null) {
    const remainingTimeMs = getRemainingTimeMs(deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const response = await this.fetchWithTimeout(
      String(inputImageUrl || '').trim(),
      {
        method: 'GET',
        includeAuth: false,
      },
      Math.min(this.timeoutMs, remainingTimeMs)
    );

    if (!response.ok) {
      const message = `Failed to download input image (${response.status})`;
      const code = normalizeAtlasErrorCode(response.status, 'input_download_failed');
      if (isRetryableStatusCode(response.status)) {
        throw new RetryableProviderError(message, code);
      }
      throw new NonRetryableProviderError(message, code);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length) {
      throw new NonRetryableProviderError('Input image download returned an empty body', 'empty_input_image');
    }

    return {
      buffer,
      contentType: String(response.headers.get('content-type') || '').trim().toLowerCase() || 'image/jpeg',
    };
  }

  async uploadInputAsset({ inputImageUrl, deadlineAt = null }) {
    const sourceAsset = await this.downloadInputAsset(inputImageUrl, deadlineAt);
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([sourceAsset.buffer], { type: sourceAsset.contentType }),
      extractUploadFilename(inputImageUrl, sourceAsset.contentType)
    );

    const remainingTimeMs = getRemainingTimeMs(deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/api/v1/model/uploadMedia`,
      {
        method: 'POST',
        body: formData,
      },
      Math.min(this.timeoutMs, remainingTimeMs)
    );
    const { body, rawText, parseError } = await readJsonResponse(response);
    const uploadedUrl = extractUploadedAssetUrl(body);

    if (response.ok && uploadedUrl) {
      return uploadedUrl;
    }

    this.logger.error('[Studio][Atlas] uploadMedia failed', buildAtlasResponseLogMeta({
      phase: 'upload_media',
      response,
      body,
      rawText,
      parseError,
      extra: {
        uploadedUrlPresent: Boolean(uploadedUrl),
      },
    }));

    const message = body?.message || `Atlas uploadMedia failed (${response.status})`;
    const code = normalizeAtlasErrorCode(body?.code || response.status, 'upload_media_failed');
    if (isRetryableStatusCode(body?.code || response.status)) {
      throw new RetryableProviderError(message, code);
    }
    throw new NonRetryableProviderError(message, code);
  }

  async createTask({
    modelAlias,
    prompt,
    inputImageUrl,
    durationSeconds = 9,
    resolution = '720p',
    aspectRatio = '9:16',
    generateAudio = true,
    deadlineAt = null,
  }) {
    const resolved = this.resolveModel(modelAlias);
    const uploadedInputUrl = await this.uploadInputAsset({
      inputImageUrl,
      deadlineAt,
    });

    const payload = this.buildCreateTaskPayload({
      modelAlias: resolved.modelAlias,
      prompt,
      uploadedInputUrl,
      durationSeconds,
      resolution,
      aspectRatio,
      generateAudio,
      resolvedModelId: resolved.resolvedModelId,
    });

    if (isAtlasDryRunEnabled()) {
      this.logger.info(
        `🧪 [Studio][Atlas Dry Run] ${ATLAS_DRY_RUN_LOG_TAG} createTask payload prepared; submission skipped`,
        {
          phase: 'create_task_dry_run',
          dryRunTag: ATLAS_DRY_RUN_LOG_TAG,
          dryRunEnv: ATLAS_DRY_RUN_ENV_VAR,
          provider: this.providerName,
          requestedModelId: payload.resolvedModelId,
          uploadedInputUrl,
          requestBody: payload.requestBody,
        }
      );
      throw new NonRetryableProviderError(
        'Atlas dry run enabled; Seedance payload logged and not submitted',
        'atlas_dry_run_enabled'
      );
    }

    const remainingTimeMs = getRemainingTimeMs(deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/api/v1/model/generateVideo`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload.requestBody),
      },
      Math.min(this.timeoutMs, remainingTimeMs)
    );
    const { body, rawText, parseError } = await readJsonResponse(response);
    const externalTaskId = extractTaskId(body);
    const responseCode = extractTaskResponseCode(body, response.status);
    const responseMeta = buildAtlasResponseLogMeta({
      phase: 'create_task',
      response,
      body,
      rawText,
      parseError,
      extra: {
        requestedModelId: payload.resolvedModelId,
      },
    });

    if (responseCode === 200 && externalTaskId) {
      if (!response.ok) {
        this.logger.warn('[Studio][Atlas] createTask returned a success envelope with a non-2xx HTTP status', responseMeta);
      }
      return {
        externalTaskId,
        resolvedModelId: payload.resolvedModelId,
        modelCapabilities: payload.capabilities,
        provider: this.providerName,
      };
    }

    if (responseCode === 200 && !externalTaskId) {
      this.logger.error('[Studio][Atlas] createTask response is missing a task id', responseMeta);
      throw new NonRetryableProviderError(
        'Atlas task creation succeeded without a task id',
        'atlas_missing_task_id'
      );
    }

    this.logger.error('[Studio][Atlas] createTask failed', responseMeta);
    const errorCode = extractTaskErrorCode(body, response.status);
    const message = extractTaskErrorMessage(body) || `Atlas task creation failed (${response.status})`;
    const code = normalizeAtlasErrorCode(errorCode);
    if (isRetryableStatusCode(errorCode)) {
      throw new RetryableProviderError(message, code);
    }
    throw new NonRetryableProviderError(message, code);
  }

  async getTask(externalTaskId, options = {}) {
    const remainingTimeMs = getRemainingTimeMs(options.deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/api/v1/model/prediction/${encodeURIComponent(externalTaskId)}`,
      { method: 'GET' },
      Math.min(this.timeoutMs, remainingTimeMs)
    );
    const { body, rawText, parseError } = await readJsonResponse(response);
    const status = extractTaskStatus(body);
    const taskId = extractTaskId(body);
    const responseCode = extractTaskResponseCode(body, response.status);
    const responseMeta = buildAtlasResponseLogMeta({
      phase: 'get_task',
      response,
      body,
      rawText,
      parseError,
      extra: {
        requestedTaskId: String(externalTaskId || '').trim() || null,
      },
    });

    if (status === 'processing') {
      return { state: 'processing', resultUrl: null, error: null };
    }

    if (status === 'completed' || status === 'succeeded') {
      const resultUrl = extractFirstOutputUrl(extractTaskOutputs(body));
      if (!resultUrl) {
        this.logger.error('[Studio][Atlas] getTask completed without a result URL', responseMeta);
        throw new RetryableProviderError('Task completed but result URL is missing', 'missing_result_url');
      }
      return { state: 'succeeded', resultUrl, error: null };
    }

    if (status === 'failed') {
      this.logger.warn('[Studio][Atlas] getTask returned a failed status', responseMeta);
      return {
        state: 'failed',
        resultUrl: null,
        error: {
          code: normalizeAtlasErrorCode(extractTaskErrorCode(body, response.status)),
          message: extractTaskErrorMessage(body) || 'Generation failed',
          retryable: false,
        },
      };
    }

    if (status === 'timeout') {
      this.logger.warn('[Studio][Atlas] getTask returned a timeout status', responseMeta);
      return {
        state: 'timed_out',
        resultUrl: null,
        error: {
          code: normalizeAtlasErrorCode('timeout', 'provider_timeout'),
          message: extractTaskErrorMessage(body) || 'Timed out waiting for provider task completion',
          retryable: true,
        },
      };
    }

    if (responseCode === 200 && !taskId) {
      this.logger.error('[Studio][Atlas] getTask response is missing a task id', responseMeta);
      throw new NonRetryableProviderError(
        'Atlas task lookup succeeded without a task id',
        'atlas_missing_task_id'
      );
    }

    if (responseCode === 200 && taskId) {
      this.logger.error('[Studio][Atlas] getTask response is missing a task status', responseMeta);
      throw new NonRetryableProviderError(
        'Atlas task status is missing from a successful response',
        'atlas_missing_task_status'
      );
    }

    this.logger.error('[Studio][Atlas] getTask failed', responseMeta);
    const errorCode = extractTaskErrorCode(body, response.status);
    const message = extractTaskErrorMessage(body) || `Atlas get task failed (${response.status})`;
    const code = normalizeAtlasErrorCode(errorCode);
    if (isRetryableStatusCode(errorCode)) {
      throw new RetryableProviderError(message, code);
    }
    throw new NonRetryableProviderError(message, code);
  }

  async waitForResult(externalTaskId, options = {}) {
    const maxAttempts = normalizePositiveInteger(options.maxAttempts, 45);
    const pollIntervalMs = normalizePositiveInteger(options.pollIntervalMs, 8000);
    const deadlineAt = resolveDeadlineAt({
      deadlineAt: options.deadlineAt,
      timeoutMs: options.timeoutMs,
    });

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (getRemainingTimeMs(deadlineAt) <= 0) {
        break;
      }

      const task = await this.getTask(externalTaskId, { deadlineAt });
      if (task.state === 'succeeded' || task.state === 'failed' || task.state === 'timed_out') {
        return task;
      }

      const remainingTimeMs = getRemainingTimeMs(deadlineAt);
      if (remainingTimeMs <= 0) {
        break;
      }

      await sleep(Math.min(pollIntervalMs, remainingTimeMs));
    }

    return {
      state: 'timed_out',
      resultUrl: null,
      error: {
        code: 'provider_timeout',
        message: 'Timed out waiting for provider task completion',
        retryable: true,
      },
    };
  }
}

export {
  ATLAS_PROVIDER_NAME,
  CANONICAL_ATLAS_MODEL_ALIAS,
  CANONICAL_ATLAS_MODEL_ID,
};

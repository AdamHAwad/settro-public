const KIE_API_BASE = 'https://api.kie.ai';
const KIE_PROVIDER_NAME = 'kie';
const CANONICAL_KLING_3_VIDEO_MODEL = 'kling-3.0/video';
const LEGACY_KLING_3_MODEL_IDS = new Set([
  'kling-3.0/image-to-video',
  'kling-3.0-image-to-video',
]);

const DEFAULT_KLING_MODEL_CANDIDATES = [
  CANONICAL_KLING_3_VIDEO_MODEL,
  'kling-3.0/image-to-video',
  'kling-3.0-image-to-video',
  'kling-2.6/image-to-video',
  'kling-2-6-image-to-video',
  'kling-v2-5-turbo-image-to-video-pro',
  'kling-v2-1-master-image-to-video',
];

const DEFAULT_SEEDANCE_MODEL_CANDIDATES = [
  // Keep alias modular for future Seedance APIs, but route to Kling-compatible models for launch.
  ...DEFAULT_KLING_MODEL_CANDIDATES,
];

const DEFAULT_CAPABILITIES = Object.freeze({
  supportsAspectRatio: false,
  supportsNegativePrompt: false,
  supportsMultiShots: false,
  requiresMode: false,
  inputImageField: 'image_urls',
  maxDurationSeconds: 10,
});

const MODEL_CAPABILITY_RULES = [
  {
    pattern: /^kling-3\.0\/video$/i,
    capabilities: {
      supportsAspectRatio: true,
      supportsNegativePrompt: false,
      supportsMultiShots: true,
      requiresMode: true,
      inputImageField: 'image_urls',
      maxDurationSeconds: 15,
    },
  },
  {
    pattern: /kling-3\.0/i,
    capabilities: {
      supportsAspectRatio: true,
      supportsNegativePrompt: true,
      supportsMultiShots: false,
      requiresMode: false,
      inputImageField: 'image_urls',
      maxDurationSeconds: 10,
    },
  },
  {
    pattern: /kling-2\.6|kling-2-6|kling-v2-5|kling-v2-1/i,
    capabilities: {
      supportsAspectRatio: true,
      supportsNegativePrompt: false,
      supportsMultiShots: false,
      requiresMode: false,
      inputImageField: 'image_urls',
      maxDurationSeconds: 10,
    },
  },
  {
    pattern: /seedance/i,
    capabilities: {
      supportsAspectRatio: true,
      supportsNegativePrompt: true,
      supportsMultiShots: false,
      requiresMode: false,
      inputImageField: 'input_urls',
      maxDurationSeconds: 10,
    },
  },
];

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

function parseJsonSafely(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function normalizeKieErrorCode(code) {
  if (code == null) return 'provider_error';
  return `kie_${String(code)}`;
}

function isRetryableKieCode(code) {
  const numeric = Number.parseInt(String(code ?? ''), 10);
  return numeric === 429 || numeric === 455 || numeric >= 500;
}

function firstNonEmpty(values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function uniqueNonEmpty(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function expandModelCandidate(value) {
  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  if (LEGACY_KLING_3_MODEL_IDS.has(trimmed.toLowerCase())) {
    return [CANONICAL_KLING_3_VIDEO_MODEL, trimmed];
  }

  return [trimmed];
}

function expandModelCandidateList(values) {
  return uniqueNonEmpty((values || []).flatMap((value) => expandModelCandidate(value)));
}

function isUnsupportedModelResponse(responseStatus, body) {
  const numericCode = Number.parseInt(String(body?.code ?? responseStatus ?? ''), 10);
  if (numericCode !== 422) {
    return false;
  }

  const message = String(body?.msg || body?.message || '')
    .trim()
    .toLowerCase();

  if (!message) {
    return true;
  }

  return (
    (message.includes('model') || message.includes('engine')) &&
    (
      message.includes('not supported') ||
      message.includes('unsupported') ||
      message.includes('not exist') ||
      message.includes('invalid')
    )
  );
}

function parseDurationSeconds(value, fallback = 10) {
  const parsed = Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function normalizeNegativePrompt(value) {
  if (!value) return '';
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean).join(', ');
  }
  return String(value).trim();
}

function normalizeKling3Mode(value, fallback = 'std') {
  const normalized = String(value ?? fallback).trim().toLowerCase();
  if (normalized === 'pro') return 'pro';
  return 'std';
}

function normalizeMultiPromptEntries(entries = []) {
  const input = Array.isArray(entries) ? entries : [];
  return input
    .map((entry) => ({
      prompt: String(entry?.prompt || '').replace(/\s+/g, ' ').trim(),
      duration: Number.parseInt(String(entry?.duration || 0), 10),
    }))
    .filter((entry) => entry.prompt && Number.isFinite(entry.duration))
    .map((entry) => ({
      prompt: entry.prompt.length > 500 ? `${entry.prompt.slice(0, 497)}...` : entry.prompt,
      duration: Math.max(1, Math.min(12, entry.duration)),
    }));
}

export class KieVideoProvider {
  constructor(options = {}) {
    this.providerName = KIE_PROVIDER_NAME;
    this.apiKey = options.apiKey || process.env.KIE_API_KEY;
    this.baseUrl = options.baseUrl || KIE_API_BASE;
    this.timeoutMs = normalizePositiveInteger(process.env.STUDIO_PROVIDER_TIMEOUT_MS, 45000);
    this.kling3Mode = normalizeKling3Mode(
      options.kling3Mode || process.env.KLING_3_MODE || process.env.STUDIO_KLING_3_MODE || 'std'
    );

    if (!this.apiKey) {
      throw new NonRetryableProviderError('KIE_API_KEY is not configured', 'missing_provider_key');
    }
  }

  getModelCapabilities(resolvedModelId) {
    const modelId = String(resolvedModelId || '').trim();
    const rule = MODEL_CAPABILITY_RULES.find((entry) => entry.pattern.test(modelId));
    if (!rule) {
      return { ...DEFAULT_CAPABILITIES };
    }
    return { ...DEFAULT_CAPABILITIES, ...rule.capabilities };
  }

  resolveModelCandidates(modelAlias) {
    if (modelAlias === 'kling_latest') {
      return expandModelCandidateList([process.env.KLING_MODEL_ID, ...DEFAULT_KLING_MODEL_CANDIDATES]);
    }

    if (modelAlias === 'seedance_latest') {
      return expandModelCandidateList([
        process.env.SEEDANCE_MODEL_ID,
        process.env.KLING_MODEL_ID,
        ...DEFAULT_SEEDANCE_MODEL_CANDIDATES,
      ]);
    }

    return expandModelCandidateList([process.env.KLING_MODEL_ID, ...DEFAULT_KLING_MODEL_CANDIDATES]);
  }

  resolveModel(modelAlias) {
    const resolvedModelId = firstNonEmpty(this.resolveModelCandidates(modelAlias));
    return {
      modelAlias,
      resolvedModelId,
      capabilities: this.getModelCapabilities(resolvedModelId),
    };
  }

  resolveModelCandidatesForRequest(modelAlias, options = {}) {
    const requestedDuration = parseDurationSeconds(options.durationSeconds, 10);
    const requiredCapabilities = options.requiredCapabilities || {};
    const strictCapabilities = Boolean(options.strictCapabilities);
    const requestedCaps = {
      supportsAspectRatio: Boolean(requiredCapabilities.supportsAspectRatio),
      supportsNegativePrompt: Boolean(requiredCapabilities.supportsNegativePrompt),
      supportsMultiShots: Boolean(requiredCapabilities.supportsMultiShots),
    };

    const allCandidates = this.resolveModelCandidates(modelAlias);
    const matchingCandidates = allCandidates.filter((candidate) => {
      const capabilities = this.getModelCapabilities(candidate);
      if (capabilities.maxDurationSeconds < requestedDuration) return false;
      if (requestedCaps.supportsAspectRatio && !capabilities.supportsAspectRatio) return false;
      if (requestedCaps.supportsNegativePrompt && !capabilities.supportsNegativePrompt) return false;
      if (requestedCaps.supportsMultiShots && !capabilities.supportsMultiShots) return false;
      return true;
    });

    if (matchingCandidates.length) {
      return matchingCandidates;
    }

    if (strictCapabilities) {
      return [];
    }

    return allCandidates;
  }

  buildCreateTaskPayload({
    modelAlias,
    prompt,
    inputImageUrl,
    durationSeconds = 10,
    sound = false,
    aspectRatio = '9:16',
    negativePrompt = '',
    multiShots = false,
    multiPrompt = [],
    resolvedModelId: explicitModelId = null,
  }) {
    const { resolvedModelId } = explicitModelId
      ? { resolvedModelId: explicitModelId }
      : this.resolveModel(modelAlias);

    if (!resolvedModelId) {
      throw new NonRetryableProviderError('Unable to resolve model id for generation', 'model_resolution_failed');
    }

    const capabilities = this.getModelCapabilities(resolvedModelId);
    const boundedDuration = Math.max(1, Math.min(
      capabilities.maxDurationSeconds,
      parseDurationSeconds(durationSeconds, 10),
    ));
    const normalizedInputImageUrl = String(inputImageUrl || '').trim();
    if (!normalizedInputImageUrl) {
      throw new NonRetryableProviderError('Input image URL is required for generation', 'missing_input_image');
    }
    const normalizedMultiPrompt = normalizeMultiPromptEntries(multiPrompt);
    const enableMultiShots = Boolean(multiShots && capabilities.supportsMultiShots && normalizedMultiPrompt.length > 0);
    const multiShotDuration = enableMultiShots
      ? normalizedMultiPrompt.reduce((sum, shot) => sum + shot.duration, 0)
      : null;
    const payloadInput = {
      prompt,
      sound: enableMultiShots ? true : Boolean(sound),
      duration: capabilities.maxDurationSeconds > 10
        ? String(Math.max(
          3,
          Math.min(
            capabilities.maxDurationSeconds,
            Math.round(enableMultiShots ? multiShotDuration : boundedDuration)
          )
        ))
        : (boundedDuration >= 9.5 ? '10' : '5'),
    };

    if (capabilities.requiresMode) {
      payloadInput.mode = this.kling3Mode;
    }

    if (capabilities.supportsMultiShots) {
      payloadInput.multi_shots = enableMultiShots;
      if (enableMultiShots) {
        payloadInput.multi_prompt = normalizedMultiPrompt;
      }
    }

    if (capabilities.inputImageField === 'image_url') {
      payloadInput.image_url = normalizedInputImageUrl;
    } else if (capabilities.inputImageField === 'input_urls') {
      payloadInput.input_urls = [normalizedInputImageUrl];
    } else {
      payloadInput.image_urls = [normalizedInputImageUrl];
    }

    if (capabilities.supportsAspectRatio && aspectRatio) {
      payloadInput.aspect_ratio = String(aspectRatio);
    }

    const normalizedNegativePrompt = normalizeNegativePrompt(negativePrompt);
    if (capabilities.supportsNegativePrompt && normalizedNegativePrompt) {
      payloadInput.negative_prompt = normalizedNegativePrompt;
    }

    return {
      modelAlias,
      resolvedModelId,
      capabilities,
      requestBody: {
        model: resolvedModelId,
        input: payloadInput,
      },
    };
  }

  async fetchWithTimeout(url, options = {}, timeoutMsOverride = null) {
    const requestTimeoutMs = normalizePositiveInteger(timeoutMsOverride, this.timeoutMs);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);

    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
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

  async createTask({
    modelAlias,
    prompt,
    inputImageUrl,
    durationSeconds = 10,
    sound = false,
    aspectRatio = '9:16',
    negativePrompt = '',
    multiShots = false,
    multiPrompt = [],
    requiredCapabilities = {},
    strictCapabilities = false,
    callBackUrl = null,
    deadlineAt = null,
  }) {
    const modelCandidates = this.resolveModelCandidatesForRequest(modelAlias, {
      durationSeconds,
      requiredCapabilities,
      strictCapabilities,
    });

    if (!modelCandidates.length) {
      throw new NonRetryableProviderError('Unable to resolve model id for generation', 'model_resolution_failed');
    }

    let lastUnsupportedError = null;

    for (let index = 0; index < modelCandidates.length; index += 1) {
      const candidateModelId = modelCandidates[index];
      const isLastCandidate = index === modelCandidates.length - 1;

      const payload = this.buildCreateTaskPayload({
        modelAlias,
        prompt,
        inputImageUrl,
        durationSeconds,
        sound,
        aspectRatio,
        negativePrompt,
        multiShots,
        multiPrompt,
        resolvedModelId: candidateModelId,
      });

      if (callBackUrl) {
        payload.requestBody.callBackUrl = callBackUrl;
      }

      const remainingTimeMs = getRemainingTimeMs(deadlineAt);
      if (remainingTimeMs <= 0) {
        throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
      }

      const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/jobs/createTask`, {
        method: 'POST',
        body: JSON.stringify(payload.requestBody),
      }, Math.min(this.timeoutMs, remainingTimeMs));

      const body = await response.json().catch(() => ({}));

      if (response.ok && Number(body.code) === 200 && body?.data?.taskId) {
        return {
          externalTaskId: String(body.data.taskId),
          resolvedModelId: payload.resolvedModelId,
          modelCapabilities: payload.capabilities,
          provider: 'kie',
        };
      }

      const message = body?.msg || body?.message || `Provider createTask failed (${response.status})`;
      const code = normalizeKieErrorCode(body?.code || response.status);

      if (isUnsupportedModelResponse(response.status, body)) {
        lastUnsupportedError = new NonRetryableProviderError(message, code);
        if (!isLastCandidate) {
          continue;
        }
      }

      if (isRetryableKieCode(body?.code || response.status)) {
        throw new RetryableProviderError(message, code);
      }
      throw new NonRetryableProviderError(message, code);
    }

    throw (
      lastUnsupportedError ||
      new NonRetryableProviderError(
        'No supported model id was accepted by provider for this request.',
        'model_not_supported'
      )
    );
  }

  async getTask(externalTaskId, options = {}) {
    const remainingTimeMs = getRemainingTimeMs(options.deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const url = `${this.baseUrl}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(externalTaskId)}`;
    const response = await this.fetchWithTimeout(url, { method: 'GET' }, Math.min(this.timeoutMs, remainingTimeMs));
    const body = await response.json().catch(() => ({}));

    if (!response.ok || Number(body.code) !== 200 || !body?.data?.state) {
      const message = body?.msg || body?.message || `Provider getTask failed (${response.status})`;
      const code = normalizeKieErrorCode(body?.code || response.status);
      if (isRetryableKieCode(body?.code || response.status)) {
        throw new RetryableProviderError(message, code);
      }
      throw new NonRetryableProviderError(message, code);
    }

    const state = String(body.data.state || '').toLowerCase();
    if (state === 'waiting' || state === 'queuing') {
      return { state: 'queued', resultUrl: null, error: null };
    }
    if (state === 'generating') {
      return { state: 'processing', resultUrl: null, error: null };
    }

    if (state === 'success') {
      const parsedResult = parseJsonSafely(body.data.resultJson, {});
      const resultUrl =
        parsedResult?.resultUrls?.[0] ||
        parsedResult?.result_urls?.[0] ||
        parsedResult?.url ||
        null;

      if (!resultUrl) {
        throw new RetryableProviderError('Task succeeded but result URL is missing', 'missing_result_url');
      }

      return { state: 'succeeded', resultUrl: String(resultUrl), error: null };
    }

    if (state === 'fail') {
      return {
        state: 'failed',
        resultUrl: null,
        error: {
          code: normalizeKieErrorCode(body.data.failCode || body.code),
          message: body.data.failMsg || body.msg || 'Generation failed',
          retryable: isRetryableKieCode(body.data.failCode || body.code),
        },
      };
    }

    return {
      state: 'processing',
      resultUrl: null,
      error: null,
    };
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
      if (task.state === 'succeeded' || task.state === 'failed') {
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

export { KIE_PROVIDER_NAME };

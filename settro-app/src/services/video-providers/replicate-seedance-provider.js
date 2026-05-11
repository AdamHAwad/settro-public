import {
  cancelPrediction,
  createPrediction,
  extractReplicateOutputUri,
  getPrediction,
  isRetryableReplicateError,
} from '../replicate-image-service.js';
import { getStudioReplicateSeedanceConfig } from '../studio-config.js';

const REPLICATE_PROVIDER_NAME = 'replicate_seedance';
const CANONICAL_REPLICATE_MODEL_ALIAS = 'seedance_latest';
const CANONICAL_REPLICATE_MODEL_NAME = 'bytedance/seedance-2.0';

const DEFAULT_CAPABILITIES = Object.freeze({
  supportsAspectRatio: true,
  supportsNegativePrompt: false,
  supportsMultiShots: false,
  requiresMode: false,
  maxDurationSeconds: 15,
});

const REPLICATE_TRANSIENT_PROVIDER_CODES = new Set([
  'replicate_missing_output',
  'replicate_e6716',
  'replicate_e8367',
  'replicate_e8765',
  'replicate_e9243',
]);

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

function extractReplicateProviderCode(error) {
  const message = String(
    error?.responseBody?.detail ||
    error?.responseBody?.error ||
    error?.message ||
    ''
  ).trim();
  const rawCode = String(error?.code || '').trim().toLowerCase();
  if (rawCode) {
    return rawCode;
  }

  const structuredCode = String(
    error?.responseBody?.code ||
    error?.responseBody?.error_code ||
    ''
  ).trim().toLowerCase();
  if (structuredCode) {
    return structuredCode.startsWith('replicate_')
      ? structuredCode
      : `replicate_${structuredCode}`;
  }

  const providerCode = message.match(/\b(E\d{4})\b/i)?.[1];
  if (providerCode) {
    return `replicate_${providerCode.toLowerCase()}`;
  }

  const statusCode = Number.parseInt(String(error?.statusCode || ''), 10);
  if (Number.isFinite(statusCode)) {
    return `replicate_${statusCode}`;
  }

  return 'replicate_provider_error';
}

function normalizeReplicateProviderError(error) {
  if (!error) {
    return {
      code: 'replicate_provider_error',
      message: 'Unknown Replicate provider error',
      retryable: false,
      fallbackEligible: false,
      statusCode: null,
    };
  }

  const statusCode = Number.parseInt(String(error?.statusCode || ''), 10);
  const code = extractReplicateProviderCode(error);
  const retryable = Boolean(
    error?.retryable ||
    isRetryableReplicateError(error)
  );
  const fallbackEligible = (
    retryable &&
    (
      REPLICATE_TRANSIENT_PROVIDER_CODES.has(code) ||
      code === 'provider_timeout' ||
      code === 'replicate_provider_timeout' ||
      !Number.isFinite(statusCode) ||
      statusCode === 429 ||
      statusCode >= 500
    )
  );

  return {
    code,
    message: String(error?.message || 'Replicate provider error').trim() || 'Replicate provider error',
    retryable,
    fallbackEligible,
    statusCode: Number.isFinite(statusCode) ? statusCode : null,
  };
}

function normalizePredictionError(prediction) {
  const message = String(
    prediction?.error ||
    prediction?.responseBody?.detail ||
    prediction?.responseBody?.error ||
    ''
  ).trim() || 'Replicate prediction failed';
  const code = extractReplicateProviderCode({
    message,
    responseBody: prediction,
  });

  return {
    code,
    message,
    retryable: REPLICATE_TRANSIENT_PROVIDER_CODES.has(code),
    fallbackEligible: REPLICATE_TRANSIENT_PROVIDER_CODES.has(code),
  };
}

function normalizeReplicateModelAlias(modelAlias) {
  const normalized = String(modelAlias || '').trim().toLowerCase();
  if (!normalized || normalized === 'kling_latest' || normalized === 'seedance_latest') {
    return CANONICAL_REPLICATE_MODEL_ALIAS;
  }
  return normalized;
}

function buildResolvedModelId(version) {
  return `${CANONICAL_REPLICATE_MODEL_NAME}:${String(version || '').trim()}`;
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

export function classifyReplicateProviderError(error) {
  return normalizeReplicateProviderError(error);
}

export function isFallbackEligibleReplicateError(error) {
  return normalizeReplicateProviderError(error).fallbackEligible;
}

export class ReplicateSeedanceVideoProvider {
  constructor(options = {}) {
    const config = getStudioReplicateSeedanceConfig();

    this.providerName = REPLICATE_PROVIDER_NAME;
    this.apiToken = String(options.apiToken || config.apiToken || '').trim();
    this.version = String(options.version || config.version || '').trim();
    this.waitSeconds = normalizePositiveInteger(
      options.waitSeconds ?? config.waitSeconds,
      10
    );
    this.cancelAfter = String(options.cancelAfter || config.cancelAfter || '5m').trim();
    this.createRetries = normalizePositiveInteger(
      options.createRetries ?? config.createRetries,
      1
    );
    this.requestTimeoutMs = normalizePositiveInteger(
      options.requestTimeoutMs ?? process.env.STUDIO_PROVIDER_TIMEOUT_MS,
      15000
    );

    if (!this.apiToken) {
      throw new NonRetryableProviderError(
        'Replicate Seedance API token is not configured',
        'missing_provider_key'
      );
    }

    if (!this.version) {
      throw new NonRetryableProviderError(
        'Replicate Seedance version is not configured',
        'missing_seedance_version'
      );
    }
  }

  getModelCapabilities() {
    return { ...DEFAULT_CAPABILITIES };
  }

  resolveModelCandidates() {
    return [buildResolvedModelId(this.version)];
  }

  resolveModel(modelAlias) {
    return {
      modelAlias: normalizeReplicateModelAlias(modelAlias),
      resolvedModelId: buildResolvedModelId(this.version),
      capabilities: this.getModelCapabilities(),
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
      return strictCapabilities ? [] : [buildResolvedModelId(this.version)];
    }

    return [buildResolvedModelId(this.version)];
  }

  buildCreateTaskInput({
    prompt,
    inputImageUrl,
    durationSeconds = 9,
    aspectRatio = '9:16',
    resolution = '720p',
    generateAudio = true,
  }) {
    const normalizedPrompt = String(prompt || '').replace(/\s+/g, ' ').trim();
    if (!normalizedPrompt) {
      throw new NonRetryableProviderError('Prompt is required for generation', 'missing_prompt');
    }

    const normalizedInputImageUrl = String(inputImageUrl || '').trim();
    if (!normalizedInputImageUrl) {
      throw new NonRetryableProviderError('Replicate input image URL is required', 'missing_input_image');
    }

    return {
      prompt: normalizedPrompt,
      image: normalizedInputImageUrl,
      duration: Math.max(1, Math.min(15, Math.round(Number(durationSeconds) || 9))),
      aspect_ratio: String(aspectRatio || '9:16'),
      resolution: String(resolution || '720p'),
      generate_audio: Boolean(generateAudio),
    };
  }

  async createTask({
    modelAlias,
    prompt,
    inputImageUrl,
    durationSeconds = 9,
    aspectRatio = '9:16',
    resolution = '720p',
    generateAudio = true,
    deadlineAt = null,
  }) {
    const remainingTimeMs = getRemainingTimeMs(deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    const resolved = this.resolveModel(modelAlias);
    const input = this.buildCreateTaskInput({
      prompt,
      inputImageUrl,
      durationSeconds,
      aspectRatio,
      resolution,
      generateAudio,
    });

    let lastError = null;
    for (let attemptIndex = 0; attemptIndex <= this.createRetries; attemptIndex += 1) {
      try {
        const prediction = await createPrediction({
          version: this.version,
          input,
          apiToken: this.apiToken,
          waitSeconds: this.waitSeconds,
          cancelAfter: this.cancelAfter,
          requestTimeoutMs: Math.min(this.requestTimeoutMs, remainingTimeMs),
        });

        const externalTaskId = String(prediction?.id || '').trim();
        if (!externalTaskId) {
          throw new NonRetryableProviderError(
            'Replicate prediction succeeded without an id',
            'replicate_missing_prediction_id'
          );
        }

        return {
          externalTaskId,
          resolvedModelId: resolved.resolvedModelId,
          modelCapabilities: resolved.capabilities,
          provider: this.providerName,
        };
      } catch (error) {
        lastError = error;
        const normalized = normalizeReplicateProviderError(error);
        const shouldRetry = attemptIndex < this.createRetries && normalized.retryable;
        if (!shouldRetry) {
          const WrappedError = normalized.retryable ? RetryableProviderError : NonRetryableProviderError;
          const wrapped = new WrappedError(normalized.message, normalized.code);
          wrapped.statusCode = normalized.statusCode;
          wrapped.fallbackEligible = normalized.fallbackEligible;
          throw wrapped;
        }
        await sleep(350 * (attemptIndex + 1));
      }
    }

    throw lastError;
  }

  async getTask(externalTaskId, options = {}) {
    const remainingTimeMs = getRemainingTimeMs(options.deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    let prediction;
    try {
      prediction = await getPrediction({
        predictionId: externalTaskId,
        apiToken: this.apiToken,
        requestTimeoutMs: Math.min(this.requestTimeoutMs, remainingTimeMs),
      });
    } catch (error) {
      const normalized = normalizeReplicateProviderError(error);
      const WrappedError = normalized.retryable ? RetryableProviderError : NonRetryableProviderError;
      const wrapped = new WrappedError(normalized.message, normalized.code);
      wrapped.statusCode = normalized.statusCode;
      wrapped.fallbackEligible = normalized.fallbackEligible;
      throw wrapped;
    }

    const status = String(prediction?.status || '').trim().toLowerCase();
    if (status === 'starting' || status === 'processing') {
      return { state: 'processing', resultUrl: null, error: null };
    }

    if (status === 'succeeded') {
      const resultUrl = extractReplicateOutputUri(prediction?.output);
      if (!resultUrl) {
        return {
          state: 'failed',
          resultUrl: null,
          error: {
            code: 'replicate_missing_output',
            message: 'Replicate prediction succeeded without an output URL',
            retryable: true,
            fallbackEligible: true,
          },
        };
      }

      return { state: 'succeeded', resultUrl, error: null };
    }

    if (status === 'canceled' || status === 'cancelled') {
      return {
        state: 'failed',
        resultUrl: null,
        error: {
          code: 'replicate_canceled',
          message: 'Replicate prediction was canceled',
          retryable: false,
          fallbackEligible: false,
        },
      };
    }

    if (status === 'failed') {
      return {
        state: 'failed',
        resultUrl: null,
        error: normalizePredictionError(prediction),
      };
    }

    return { state: 'processing', resultUrl: null, error: null };
  }

  async cancelTask(externalTaskId, options = {}) {
    const remainingTimeMs = getRemainingTimeMs(options.deadlineAt);
    if (remainingTimeMs <= 0) {
      throw new RetryableProviderError('Provider request timed out', 'provider_timeout');
    }

    try {
      await cancelPrediction({
        predictionId: externalTaskId,
        apiToken: this.apiToken,
        requestTimeoutMs: Math.min(this.requestTimeoutMs, remainingTimeMs),
      });
    } catch (error) {
      const normalized = normalizeReplicateProviderError(error);
      const WrappedError = normalized.retryable ? RetryableProviderError : NonRetryableProviderError;
      const wrapped = new WrappedError(normalized.message, normalized.code);
      wrapped.statusCode = normalized.statusCode;
      wrapped.fallbackEligible = normalized.fallbackEligible;
      throw wrapped;
    }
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
        fallbackEligible: true,
      },
    };
  }
}

export {
  CANONICAL_REPLICATE_MODEL_ALIAS,
  CANONICAL_REPLICATE_MODEL_NAME,
  REPLICATE_PROVIDER_NAME,
};

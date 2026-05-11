const DEFAULT_OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3-pro-image-preview';
const DEFAULT_OPENROUTER_APP_TITLE = 'Settro Brand Logo Processor';
const DEFAULT_GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_GEMINI_MODEL = 'gemini-3-pro-image-preview';
const DEFAULT_IMAGE_SIZE = '2K';
const DEFAULT_STAGE_TIMEOUT_MS = 25000;
const DEFAULT_MAX_INPUT_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_INPUT_BYTES = 18 * 1024 * 1024;
const DEFAULT_MAX_OUTPUT_BYTES = 15 * 1024 * 1024;
const DEFAULT_MAX_RETRIES = 1;
const RETRYABLE_NO_IMAGE_FINISH_REASONS = new Set([
  'NO_IMAGE',
  'IMAGE_OTHER',
  'OTHER',
  'FINISH_REASON_UNSPECIFIED',
]);
const NON_RETRYABLE_NO_IMAGE_FINISH_REASONS = new Set([
  'SAFETY',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
  'RECITATION',
  'LANGUAGE',
]);

export const NANO_BANANA_UPSCALE_PROMPT = `Stylize the input image into a refined embossed/engraved 3D finish while preserving its exact content and composition.

Hard preservation constraints:
- Keep all original elements, structure, geometry, proportions, alignment, and framing unchanged.
- Do not add or remove objects, symbols, or text.
- If text exists, preserve exact characters, spelling, punctuation, and layout.
- Keep camera angle/perspective/crop identical.

Stylization goals:
- Convert flat visual treatment into dimensional relief (subtle bevel + depth).
- Add realistic edge highlights, inner shading, and gentle ambient occlusion.
- Add soft, natural micro-shadows to enhance depth without changing layout.
- Apply a premium material finish to foreground elements (e.g., matte metal/resin/inked relief look) while retaining original design identity.
- Increase perceived depth, separation, and polish; keep the result clean and realistic.

Modern style direction:
- Target a contemporary, clean 3D look (premium digital brand aesthetic), not vintage signage.
- Use restrained bevel depth, tighter highlights, and cleaner shadow falloff.
- Keep surfaces smooth and refined (minimal patina/grain/aged texture).
- Avoid antique/retro cues such as worn edges, heavy engraving, ornate flourishes, or sepia-style aging.

Context rules (generalized):
- Preserve the source image’s existing color relationships and scene context by default.
- Do not impose a new palette or background style unless needed for subtle depth/readability.
- Keep any background treatment minimal and consistent with the source environment.

Quality/safety constraints:
- Crisp edges, no warping, no melted shapes, no blur, no artifact noise.
- No new decorative elements unless explicitly requested.
- Maintain high legibility and faithful brand/content identity.`;

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseNonNegativeInt(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

function normalizeBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return DEFAULT_GEMINI_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

function normalizeOpenRouterUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return DEFAULT_OPENROUTER_API_URL;
  return raw.replace(/\/+$/, '');
}

function normalizeText(value, fallback = '') {
  const normalized = String(value || '').trim();
  return normalized || fallback;
}

function normalizeGeminiError(payload, fallback) {
  if (!payload || typeof payload !== 'object') {
    return fallback;
  }
  const topLevel = String(payload.message || '').trim();
  if (topLevel) return topLevel;
  const nested = String(payload?.error?.message || payload?.error?.status || '').trim();
  if (nested) return nested;
  return fallback;
}

function normalizeOpenRouterError(payload, fallback) {
  if (!payload || typeof payload !== 'object') {
    return fallback;
  }
  const nested = String(payload?.error?.message || payload?.error?.metadata?.raw || '').trim();
  if (nested) return nested;
  const topLevel = String(payload.message || '').trim();
  if (topLevel) return topLevel;
  return fallback;
}

function isRetryableStatus(statusCode) {
  return statusCode === 429 || statusCode === 500 || statusCode === 503 || statusCode === 504;
}

function isRetryableError(error) {
  if (!error) return false;
  if (typeof error?.retryable === 'boolean') {
    return error.retryable;
  }
  if (error?.name === 'AbortError') return true;
  const statusCode = Number.parseInt(String(error?.statusCode || ''), 10);
  if (Number.isFinite(statusCode) && isRetryableStatus(statusCode)) {
    return true;
  }
  return false;
}

function normalizeFinishReason(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return normalized || null;
}

function toMessageText(value) {
  const normalized = String(value || '').trim();
  return normalized || null;
}

function extractNoImageDiagnostics(payload) {
  const promptFeedback = payload?.promptFeedback || payload?.prompt_feedback || null;
  const promptBlockReason = normalizeFinishReason(
    promptFeedback?.blockReason || promptFeedback?.block_reason
  );
  const promptBlockReasonMessage = toMessageText(
    promptFeedback?.blockReasonMessage || promptFeedback?.block_reason_message
  );

  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  const firstCandidate = candidates[0] || null;
  const finishReason = normalizeFinishReason(
    firstCandidate?.finishReason || firstCandidate?.finish_reason
  );
  const finishMessage = toMessageText(
    firstCandidate?.finishMessage || firstCandidate?.finish_message
  );
  const parts = Array.isArray(firstCandidate?.content?.parts)
    ? firstCandidate.content.parts
    : [];
  const textHint = parts
    .map((part) => toMessageText(part?.text))
    .filter(Boolean)
    .join(' ')
    .slice(0, 180) || null;

  return {
    promptBlockReason,
    promptBlockReasonMessage,
    finishReason,
    finishMessage,
    textHint,
  };
}

function isRetryableNoImageResponse(diagnostics) {
  if (!diagnostics) return false;
  if (diagnostics.promptBlockReason) return false;

  if (!diagnostics.finishReason) {
    return true;
  }

  if (NON_RETRYABLE_NO_IMAGE_FINISH_REASONS.has(diagnostics.finishReason)) {
    return false;
  }
  if (RETRYABLE_NO_IMAGE_FINISH_REASONS.has(diagnostics.finishReason)) {
    return true;
  }
  return false;
}

function buildNoImageOutputError(payload) {
  const diagnostics = extractNoImageDiagnostics(payload);
  const details = [];

  if (diagnostics.finishReason) {
    details.push(`finishReason=${diagnostics.finishReason}`);
  }
  if (diagnostics.finishMessage) {
    details.push(`finishMessage=${diagnostics.finishMessage}`);
  }
  if (diagnostics.promptBlockReason) {
    details.push(`promptBlockReason=${diagnostics.promptBlockReason}`);
  }
  if (diagnostics.promptBlockReasonMessage) {
    details.push(`promptBlockReasonMessage=${diagnostics.promptBlockReasonMessage}`);
  }
  if (diagnostics.textHint) {
    details.push(`textHint=${diagnostics.textHint}`);
  }

  const message = details.length > 0
    ? `Nano Banana response did not include image output (${details.join(', ')})`
    : 'Nano Banana response did not include image output';
  const error = new Error(message);
  error.retryable = isRetryableNoImageResponse(diagnostics);
  error.finishReason = diagnostics.finishReason;
  error.promptBlockReason = diagnostics.promptBlockReason;
  return error;
}

function buildOpenRouterNoImageOutputError(payload) {
  const choices = Array.isArray(payload?.choices) ? payload.choices : [];
  const content = toMessageText(choices[0]?.message?.content);
  const details = [];
  if (content) {
    details.push(`assistantText=${content.slice(0, 180)}`);
  }
  return new Error(
    details.length > 0
      ? `Nano Banana response did not include image output (${details.join(', ')})`
      : 'Nano Banana response did not include image output'
  );
}

function buildProviderSummaryError(openRouterError, googleError) {
  const openRouterMessage = String(
    openRouterError?.message || openRouterError || 'OpenRouter primary failed'
  );
  const googleMessage = String(
    googleError?.message || googleError || 'Google fallback failed'
  );
  const error = new Error(
    `OpenRouter primary failed: ${openRouterMessage}; Google fallback failed: ${googleMessage}`
  );
  error.openRouterError = openRouterError || null;
  error.googleError = googleError || null;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return {
      response,
      text,
      json,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function ensureImageMimeType(mimeType, providerLabel = 'Nano Banana') {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (!normalized.startsWith('image/')) {
    throw new Error(`${providerLabel} returned invalid image mime type: ${normalized || '<empty>'}`);
  }
  return normalized;
}

function ensureBase64Payload(value, providerLabel = 'Nano Banana') {
  const normalized = String(value || '').trim();
  if (!normalized) {
    throw new Error(`${providerLabel} returned empty image payload`);
  }
  return normalized;
}

function normalizeAspectRatio(value) {
  const normalized = String(value || '').trim();
  return normalized || null;
}

function buildImageDataUrl(buffer, mimeType) {
  return `data:${ensureImageMimeType(mimeType)};base64,${buffer.toString('base64')}`;
}

function decodeImageDataUrl(value) {
  const normalized = String(value || '').trim();
  const match = normalized.match(/^data:([^;,]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('OpenRouter returned invalid image data URL');
  }

  return {
    contentType: ensureImageMimeType(match[1], 'OpenRouter'),
    buffer: Buffer.from(ensureBase64Payload(match[2], 'OpenRouter'), 'base64'),
  };
}

function validateInputBytes(imageBuffer, maxInputBytes, label = 'Nano Banana input image') {
  if (!imageBuffer?.length) {
    throw new Error(`${label} is empty`);
  }
  if (imageBuffer.length > maxInputBytes) {
    throw new Error(`${label} exceeds size limit`);
  }
}

function validateOutputBytes(outputBuffer, maxOutputBytes) {
  if (!outputBuffer?.length) {
    throw new Error('Nano Banana returned empty output');
  }
  if (outputBuffer.length > maxOutputBytes) {
    throw new Error('Nano Banana output exceeds size limit');
  }
}

function normalizeNanoBananaConfig(config = {}) {
  const baseStageTimeoutMs = parsePositiveInt(
    config?.stageTimeoutMs ?? process.env.GEMINI_STAGE_TIMEOUT_MS,
    DEFAULT_STAGE_TIMEOUT_MS
  );
  const maxInputBytes = parsePositiveInt(
    config?.maxInputBytes ?? process.env.GEMINI_MAX_INPUT_BYTES,
    DEFAULT_MAX_INPUT_BYTES
  );
  const maxTotalInputBytes = parsePositiveInt(
    config?.maxTotalInputBytes ?? process.env.GEMINI_MAX_TOTAL_INPUT_BYTES,
    DEFAULT_MAX_TOTAL_INPUT_BYTES
  );
  const maxOutputBytes = parsePositiveInt(
    config?.maxOutputBytes ?? process.env.GEMINI_MAX_OUTPUT_BYTES,
    DEFAULT_MAX_OUTPUT_BYTES
  );
  const maxRetries = parseNonNegativeInt(
    config?.maxRetries ?? process.env.GEMINI_MAX_RETRIES,
    DEFAULT_MAX_RETRIES
  );
  const imageSize = normalizeText(
    config?.imageSize ?? process.env.GEMINI_NANO_BANANA_IMAGE_SIZE,
    DEFAULT_IMAGE_SIZE
  );
  const googleApiKey = normalizeText(
    config?.googleApiKey ?? config?.apiKey ?? process.env.GEMINI_API_KEY
  );
  const googleApiBaseUrl = normalizeBaseUrl(
    config?.googleApiBaseUrl ?? config?.apiBaseUrl ?? process.env.GEMINI_API_BASE_URL
  );
  const googleModel = normalizeText(
    config?.googleModel ?? config?.model ?? process.env.GEMINI_NANO_BANANA_MODEL,
    DEFAULT_GEMINI_MODEL
  );
  const openRouterApiKey = normalizeText(
    config?.openRouterApiKey ?? process.env.OPENROUTER_API_KEY
  );
  const openRouterApiUrl = normalizeOpenRouterUrl(
    config?.openRouterApiUrl ?? DEFAULT_OPENROUTER_API_URL
  );
  const openRouterModel = normalizeText(
    config?.openRouterModel,
    DEFAULT_OPENROUTER_MODEL
  );
  const openRouterStageTimeoutMs = parsePositiveInt(
    config?.openRouterStageTimeoutMs ?? config?.stageTimeoutMs,
    baseStageTimeoutMs
  );
  const googleStageTimeoutMs = parsePositiveInt(
    config?.googleStageTimeoutMs ?? config?.stageTimeoutMs,
    baseStageTimeoutMs
  );
  const httpReferer = normalizeText(
    config?.httpReferer ?? process.env.BASE_URL
  );
  const openRouterAppTitle = normalizeText(
    config?.openRouterAppTitle,
    DEFAULT_OPENROUTER_APP_TITLE
  );

  return {
    openRouterApiKey,
    openRouterApiUrl,
    openRouterModel,
    openRouterStageTimeoutMs,
    googleApiKey,
    googleApiBaseUrl,
    googleModel,
    googleStageTimeoutMs,
    imageSize,
    stageTimeoutMs: baseStageTimeoutMs,
    maxInputBytes,
    maxTotalInputBytes,
    maxOutputBytes,
    maxRetries,
    httpReferer,
    openRouterAppTitle,
    // Legacy Google-only aliases preserved for compatibility.
    apiKey: googleApiKey,
    apiBaseUrl: googleApiBaseUrl,
    model: googleModel,
  };
}

export function getGeminiNanoBananaConfig() {
  return normalizeNanoBananaConfig();
}

export function getNanoBananaTotalStageTimeoutMs(config = getGeminiNanoBananaConfig()) {
  const normalized = normalizeNanoBananaConfig(config);
  return normalized.openRouterStageTimeoutMs + normalized.googleStageTimeoutMs;
}

export function extractGeminiInlineImage(payload) {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  for (const candidate of candidates) {
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    for (const part of parts) {
      const inlineData = part?.inlineData || part?.inline_data || null;
      if (!inlineData || typeof inlineData !== 'object') continue;
      const mimeType = ensureImageMimeType(
        inlineData?.mimeType || inlineData?.mime_type,
        'Gemini'
      );
      const base64Data = ensureBase64Payload(inlineData?.data, 'Gemini');
      return {
        buffer: Buffer.from(base64Data, 'base64'),
        contentType: mimeType,
      };
    }
  }
  return null;
}

function extractOpenRouterImage(payload) {
  const choices = Array.isArray(payload?.choices) ? payload.choices : [];
  for (const choice of choices) {
    const images = Array.isArray(choice?.message?.images) ? choice.message.images : [];
    for (const image of images) {
      const url = image?.image_url?.url || image?.imageUrl?.url || null;
      if (!url) continue;
      try {
        return decodeImageDataUrl(url);
      } catch {
        continue;
      }
    }
  }
  return null;
}

function normalizeNanoBananaInputImages({
  imageBuffer,
  mimeType,
  inputImages,
}) {
  const rawImages =
    Array.isArray(inputImages) && inputImages.length > 0
      ? inputImages
      : [{ imageBuffer, mimeType }];

  return rawImages.map((entry) => {
    const buffer = Buffer.isBuffer(entry?.imageBuffer)
      ? entry.imageBuffer
      : Buffer.isBuffer(entry?.buffer)
        ? entry.buffer
        : Buffer.from(entry?.imageBuffer || entry?.buffer || []);
    return {
      buffer,
      mimeType: ensureImageMimeType(
        entry?.mimeType || entry?.contentType || mimeType || 'image/png'
      ),
    };
  });
}

function validateInputImages(inputImages, config) {
  const normalizedImages = Array.isArray(inputImages) ? inputImages : [];
  let totalBytes = 0;

  normalizedImages.forEach((image, index) => {
    const label =
      normalizedImages.length > 1
        ? `Nano Banana input image ${index + 1}`
        : 'Nano Banana input image';
    validateInputBytes(image?.buffer, config.maxInputBytes, label);
    totalBytes += image.buffer.length;
  });

  if (totalBytes > config.maxTotalInputBytes) {
    throw new Error('Nano Banana combined input images exceed size limit');
  }
}

async function requestOpenRouterNanoBanana({
  inputImages,
  promptText,
  config,
  fetchImpl,
}) {
  const payload = {
    model: config.openRouterModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: promptText },
          ...inputImages.map((image) => ({
            type: 'image_url',
            image_url: {
              url: buildImageDataUrl(image.buffer, image.mimeType),
            },
          })),
        ],
      },
    ],
    modalities: ['image', 'text'],
    image_config: {
      image_size: config.imageSize,
    },
    provider: {
      allowFallbacks: false,
    },
    stream: false,
  };

  const headers = {
    Authorization: `Bearer ${config.openRouterApiKey}`,
    'Content-Type': 'application/json',
    'X-Title': config.openRouterAppTitle,
  };
  if (config.httpReferer) {
    headers['HTTP-Referer'] = config.httpReferer;
  }

  let lastError = null;
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    try {
      const { response, json, text } = await fetchJsonWithTimeout(
        config.openRouterApiUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        },
        config.openRouterStageTimeoutMs,
        fetchImpl
      );
      if (!response.ok) {
        const fallback = `OpenRouter Nano Banana request failed (${response.status})`;
        const detail = normalizeOpenRouterError(json, text || fallback);
        const error = new Error(detail || fallback);
        error.statusCode = response.status;
        throw error;
      }

      const extracted = extractOpenRouterImage(json);
      if (!extracted) {
        throw buildOpenRouterNoImageOutputError(json);
      }

      validateOutputBytes(extracted.buffer, config.maxOutputBytes);
      return extracted;
    } catch (error) {
      lastError = error;
      const shouldRetry = attempt < config.maxRetries && isRetryableError(error);
      if (!shouldRetry) {
        break;
      }
      await sleep(300 * (attempt + 1));
    }
  }

  throw lastError || new Error('Unknown OpenRouter Nano Banana error');
}

async function requestGeminiNanoBanana({
  inputImages,
  promptText,
  aspectRatio,
  config,
  fetchImpl,
}) {
  const imageConfig = {
    imageSize: config.imageSize,
  };
  const normalizedAspectRatio = normalizeAspectRatio(aspectRatio);
  if (normalizedAspectRatio) {
    imageConfig.aspectRatio = normalizedAspectRatio;
  }

  const requestUrl = `${config.googleApiBaseUrl}/models/${encodeURIComponent(config.googleModel)}:generateContent`;
  const payload = {
    contents: [
      {
        parts: [
          { text: promptText },
          ...inputImages.map((image) => ({
            inline_data: {
              mime_type: image.mimeType,
              data: image.buffer.toString('base64'),
            },
          })),
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig,
    },
  };

  let lastError = null;
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    try {
      const { response, json, text } = await fetchJsonWithTimeout(
        requestUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.googleApiKey,
          },
          body: JSON.stringify(payload),
        },
        config.googleStageTimeoutMs,
        fetchImpl
      );

      if (!response.ok) {
        const fallback = `Nano Banana request failed (${response.status})`;
        const detail = normalizeGeminiError(json, text || fallback);
        const error = new Error(detail || fallback);
        error.statusCode = response.status;
        throw error;
      }

      const extracted = extractGeminiInlineImage(json);
      if (!extracted) {
        throw buildNoImageOutputError(json);
      }
      validateOutputBytes(extracted.buffer, config.maxOutputBytes);
      return extracted;
    } catch (error) {
      lastError = error;
      const shouldRetry = attempt < config.maxRetries && isRetryableError(error);
      if (!shouldRetry) {
        break;
      }
      await sleep(300 * (attempt + 1));
    }
  }

  throw lastError || new Error('Unknown Gemini Nano Banana error');
}

export async function upscaleWithNanoBananaImage({
  imageBuffer,
  mimeType,
  inputImages,
  prompt = NANO_BANANA_UPSCALE_PROMPT,
  aspectRatio,
  config = getGeminiNanoBananaConfig(),
  fetchImpl = fetch,
}) {
  const normalizedConfig = normalizeNanoBananaConfig(config);
  const normalizedInputImages = normalizeNanoBananaInputImages({
    imageBuffer,
    mimeType,
    inputImages,
  });
  validateInputImages(normalizedInputImages, normalizedConfig);

  const promptText = normalizeText(prompt, NANO_BANANA_UPSCALE_PROMPT);
  const usingMultipleImages = normalizedInputImages.length > 1;

  let openRouterError = null;
  if (normalizedConfig.openRouterApiKey) {
    try {
      return await requestOpenRouterNanoBanana({
        inputImages: normalizedInputImages,
        promptText,
        config: normalizedConfig,
        fetchImpl,
      });
    } catch (error) {
      openRouterError = error;
      if (usingMultipleImages) {
        console.warn('[Nano Banana] OpenRouter multi-image request failed', {
          error: error?.message || 'openrouter_multi_image_failed',
        });
      }
    }
  } else {
    openRouterError = new Error('OpenRouter API key is not configured');
  }

  let googleError = null;
  if (normalizedConfig.googleApiKey) {
    try {
      return await requestGeminiNanoBanana({
        inputImages: normalizedInputImages,
        promptText,
        aspectRatio,
        config: normalizedConfig,
        fetchImpl,
      });
    } catch (error) {
      googleError = error;
      if (usingMultipleImages) {
        console.warn('[Nano Banana] Gemini multi-image request failed', {
          error: error?.message || 'gemini_multi_image_failed',
        });
      }
    }
  } else {
    googleError = new Error('Gemini API key is not configured');
  }

  throw buildProviderSummaryError(openRouterError, googleError);
}

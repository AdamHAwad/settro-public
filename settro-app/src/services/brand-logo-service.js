import dns from 'node:dns/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import logger from '../lib/logger.js';
import { getSupabaseAdmin } from '../lib/supabase-admin.js';
import {
  downloadReplicateOutputUri,
  extractReplicateOutputUri,
  getReplicatePipelineConfig,
  runReplicatePredictionSync,
} from './replicate-image-service.js';
import {
  NANO_BANANA_UPSCALE_PROMPT,
  getGeminiNanoBananaConfig,
  getNanoBananaTotalStageTimeoutMs,
  upscaleWithNanoBananaImage,
} from './gemini-image-service.js';

const execFileAsync = promisify(execFile);

const MAX_SOURCE_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PROCESSED_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_MANUAL_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;
const REMOVE_BG_TIMEOUT_MS = 15000;
const SIGNED_URL_TTL_SECONDS = 15 * 60;
const BRAND_ASSET_BUCKET = 'brand-assets';
const BRAND_ASSET_FILE_SIZE_LIMIT = `${MAX_PROCESSED_IMAGE_BYTES}`;
const MIN_LOGO_CANDIDATE_SCORE = 35;
const LOGO_NORMALIZE_MAX_DIMENSION = 1200;
const REPLICATE_RASTERIZE_MAX_DIMENSION = 1200;
const REPLICATE_CHAIN_TIMEOUT_MS = 45000;
const MIN_NON_TRANSPARENT_ALPHA_AVG = 0.5;
const REMOVE_BG_API_URL = 'https://api.remove.bg/v1.0/removebg';
const LOW_VALUE_ASSET_TOKENS = [
  'dummy',
  'placeholder',
  'spacer',
  'tracemyip',
  'tracker',
  'tracking',
  'doubleclick',
  'pixel',
  '1x1',
];

let brandAssetBucketReady = false;
let ensureBrandAssetBucketPromise = null;

function getFfmpegExecutable() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

function getFfprobeExecutable() {
  return process.env.FFPROBE_PATH || 'ffprobe';
}

function parseUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) {
    throw new Error('Logo URL is empty');
  }
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP/HTTPS URLs are allowed for logo discovery');
  }
  return parsed;
}

function isPrivateIpv4(ip) {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => Number.isNaN(value))) return true;

  const [a, b] = octets;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }

  // IPv4-mapped address
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.split('::ffff:')[1];
    if (mapped && net.isIP(mapped) === 4) {
      return isPrivateIpv4(mapped);
    }
  }

  return false;
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

export async function assertSafePublicUrl(rawUrl) {
  const parsed = parseUrl(rawUrl);
  const host = parsed.hostname.toLowerCase();

  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Unsafe logo URL host');
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    throw new Error('Unsafe logo URL IP address');
  }

  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  for (const record of records) {
    if (record?.address && isPrivateIp(record.address)) {
      throw new Error('Unsafe logo URL resolves to private network');
    }
  }

  return parsed.toString();
}

function resolveAssetUrl(baseUrl, source) {
  try {
    return new URL(String(source || '').trim(), baseUrl).toString();
  } catch {
    return null;
  }
}

function isLowValueAssetUrl(value) {
  const normalized = String(value || '').toLowerCase();
  if (!normalized) return true;
  return LOW_VALUE_ASSET_TOKENS.some((token) => normalized.includes(token));
}

function buildCloudinaryOriginalVariant(sourceUrl) {
  try {
    const parsed = new URL(String(sourceUrl || '').trim());
    const marker = '/image/upload/';
    const markerIndex = parsed.pathname.indexOf(marker);
    if (markerIndex === -1) return null;

    const prefix = parsed.pathname.slice(0, markerIndex + marker.length);
    const suffix = parsed.pathname.slice(markerIndex + marker.length);
    const firstSlashIndex = suffix.indexOf('/');
    if (firstSlashIndex <= 0 || firstSlashIndex >= suffix.length - 1) return null;

    const firstSegment = suffix.slice(0, firstSlashIndex);
    const remainder = suffix.slice(firstSlashIndex + 1);
    if (!remainder) return null;

    const looksTransformSegment =
      firstSegment.includes(',') ||
      firstSegment.includes('_') ||
      /^t_[^/]+$/i.test(firstSegment);
    const isVersionSegment = /^v\d+$/i.test(firstSegment);
    if (!looksTransformSegment || isVersionSegment) {
      return null;
    }

    parsed.pathname = `${prefix}${remainder}`;
    return parsed.toString();
  } catch {
    return null;
  }
}

function addCandidate(candidates, source, reason) {
  const url = String(source || '').trim();
  if (!url) return;
  const variants = [{ value: url, reasonTag: reason }];
  const cloudinaryOriginal = buildCloudinaryOriginalVariant(url);
  if (cloudinaryOriginal) {
    variants.push({
      value: cloudinaryOriginal,
      reasonTag: `${reason}:cloudinary-original`,
    });
  }

  for (const variant of variants) {
    const variantUrl = String(variant.value || '').trim();
    if (!variantUrl) continue;
    if (variantUrl.startsWith('data:')) continue;
    if (variantUrl.length > 2000) continue;
    if (isLowValueAssetUrl(variantUrl)) continue;

    const key = variantUrl.toLowerCase();
    const existing = candidates.get(key);
    if (!existing) {
      candidates.set(key, { url: variantUrl, reasons: [variant.reasonTag] });
      continue;
    }

    if (!existing.reasons.includes(variant.reasonTag)) {
      existing.reasons.push(variant.reasonTag);
    }
  }
}

function scoreLogoCandidate(candidateUrl, reasons = []) {
  const value = String(candidateUrl || '').toLowerCase();
  const reasonsText = reasons.join(' ').toLowerCase();

  let score = 0;
  const hasLogoKeyword =
    value.includes('logo') || value.includes('brand') || value.includes('wordmark');
  const hasTransparentHint =
    value.endsWith('.png') ||
    value.includes('.png?') ||
    value.endsWith('.webp') ||
    value.includes('.webp?') ||
    value.endsWith('.svg') ||
    value.includes('.svg?');

  if (value.includes('logo')) score += 60;
  if (value.includes('brand')) score += 35;
  if (value.includes('wordmark')) score += 30;
  if (value.includes('header') || value.includes('nav')) score += 15;

  if (reasonsText.includes('meta-logo')) score += 45;
  if (reasonsText.includes('header')) score += 10;
  if (reasonsText.includes('img-logo')) score += 20;
  if (reasonsText.includes('og-image')) score += 8;
  if (reasonsText.includes('cloudinary-original')) score += 50;

  // Header/logo-class hints alone can still point at non-logo hero images.
  if (!hasLogoKeyword && !hasTransparentHint && (reasonsText.includes('img-logo') || reasonsText.includes('header-img'))) {
    score -= 30;
  }
  if (!hasLogoKeyword && value.includes('/whitelabel/')) {
    score -= 20;
  }

  if (value.includes('icon') || value.includes('favicon') || value.includes('sprite')) {
    score -= 120;
  }
  if (isLowValueAssetUrl(value)) {
    score -= 250;
  }

  if (value.endsWith('.png') || value.includes('.png?')) score += 28;
  if (value.endsWith('.webp') || value.includes('.webp?')) score += 20;
  if (value.endsWith('.svg') || value.includes('.svg?')) score += 16;
  if (value.endsWith('.jpg') || value.endsWith('.jpeg') || value.includes('.jpg?') || value.includes('.jpeg?')) {
    score += 8;
  }

  if (value.includes('/image/upload/w_') || value.includes('/image/upload/c_') || value.includes('/image/upload/q_')) {
    score -= 20;
  }

  return score;
}

export function extractLogoCandidatesFromHtml(html, baseUrl) {
  const candidates = new Map();
  const doc = String(html || '');

  const metaRegex = /<meta[^>]+(?:property|name)=["']([^"']+)["'][^>]+content=["']([^"']+)["'][^>]*>/gi;
  let metaMatch;
  while ((metaMatch = metaRegex.exec(doc)) !== null) {
    const key = String(metaMatch[1] || '').toLowerCase();
    if (!['og:image', 'og:logo', 'twitter:image', 'twitter:image:src'].includes(key)) {
      continue;
    }
    const resolved = resolveAssetUrl(baseUrl, metaMatch[2]);
    if (resolved) addCandidate(candidates, resolved, key === 'og:image' ? 'og-image' : 'meta-logo');
  }

  const logoImgRegex = /<img[^>]*?(?:class|id|alt)=["'][^"']*(logo|brand|wordmark)[^"']*["'][^>]*?>/gi;
  let logoImgMatch;
  while ((logoImgMatch = logoImgRegex.exec(doc)) !== null) {
    const srcMatch = logoImgMatch[0].match(/src=["']([^"']+)["']/i);
    if (!srcMatch) continue;
    const resolved = resolveAssetUrl(baseUrl, srcMatch[1]);
    if (resolved) addCandidate(candidates, resolved, 'img-logo');
  }

  const headerImgRegex = /<(header|nav)[^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/gi;
  let headerMatch;
  while ((headerMatch = headerImgRegex.exec(doc)) !== null) {
    const resolved = resolveAssetUrl(baseUrl, headerMatch[2]);
    if (resolved) addCandidate(candidates, resolved, 'header-img');
  }

  const fallbackImgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  let fallbackMatch;
  let fallbackCount = 0;
  while ((fallbackMatch = fallbackImgRegex.exec(doc)) !== null && fallbackCount < 15) {
    const resolved = resolveAssetUrl(baseUrl, fallbackMatch[1]);
    if (!resolved) continue;
    fallbackCount += 1;
    addCandidate(candidates, resolved, 'image-fallback');
  }

  return Array.from(candidates.values())
    .map((candidate) => ({
      ...candidate,
      score: scoreLogoCandidate(candidate.url, candidate.reasons),
    }))
    .sort((a, b) => b.score - a.score);
}

async function fetchImageBuffer(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'SettroLogoBot/1.0 (+https://settro.net)',
        Accept: 'image/*,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`Logo request failed (${response.status})`);
    }

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      throw new Error('Logo candidate is not an image');
    }

    const contentLength = Number.parseInt(String(response.headers.get('content-length') || ''), 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_SOURCE_IMAGE_BYTES) {
      throw new Error('Logo candidate is too large');
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      throw new Error('Logo candidate is empty');
    }
    if (buffer.length > MAX_SOURCE_IMAGE_BYTES) {
      throw new Error('Logo candidate is too large');
    }

    return { buffer, contentType };
  } finally {
    clearTimeout(timeout);
  }
}

function extensionFromMime(contentType) {
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  if (contentType.includes('gif')) return 'gif';
  if (contentType.includes('svg')) return 'svg';
  return 'jpg';
}

function isBucketAlreadyExistsError(error) {
  const status = Number(error?.statusCode || error?.status || 0);
  const message = String(error?.message || '').toLowerCase();
  return status === 409 || message.includes('already exists');
}

function isBucketMissingError(error) {
  const status = Number(error?.statusCode || error?.status || 0);
  const message = String(error?.message || '').toLowerCase();
  return (
    status === 404 ||
    message.includes('bucket not found') ||
    message.includes('not found')
  );
}

async function ensureBrandAssetBucket(supabase) {
  if (brandAssetBucketReady) return;
  if (ensureBrandAssetBucketPromise) {
    await ensureBrandAssetBucketPromise;
    return;
  }

  ensureBrandAssetBucketPromise = (async () => {
    const createResult = await supabase.storage.createBucket(BRAND_ASSET_BUCKET, {
      public: false,
      fileSizeLimit: BRAND_ASSET_FILE_SIZE_LIMIT,
      allowedMimeTypes: ['image/png', 'image/webp', 'image/jpeg'],
    });

    if (createResult.error && !isBucketAlreadyExistsError(createResult.error)) {
      throw new Error(`Failed to ensure brand asset bucket: ${createResult.error.message}`);
    }

    brandAssetBucketReady = true;
  })();

  try {
    await ensureBrandAssetBucketPromise;
  } finally {
    ensureBrandAssetBucketPromise = null;
  }
}

async function uploadLogoAssetToBrandBucket(supabase, pathKey, assetBuffer, contentType) {
  return supabase.storage.from(BRAND_ASSET_BUCKET).upload(pathKey, assetBuffer, {
    upsert: true,
    contentType,
    cacheControl: '3600',
  });
}

async function runFfmpeg(args, options = {}) {
  const ffmpeg = getFfmpegExecutable();
  try {
    return await execFileAsync(ffmpeg, args, {
      maxBuffer: 8 * 1024 * 1024,
      ...options,
    });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`ffmpeg executable not found (FFMPEG_PATH=${ffmpeg})`);
    }
    throw error;
  }
}

async function runFfprobe(args) {
  const ffprobe = getFfprobeExecutable();
  try {
    return await execFileAsync(ffprobe, args, { maxBuffer: 8 * 1024 * 1024 });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`ffprobe executable not found (FFPROBE_PATH=${ffprobe})`);
    }
    throw error;
  }
}

function isSvgContentType(contentType) {
  return String(contentType || '').toLowerCase().includes('svg');
}

function getRemoveBgApiKey() {
  const raw = process.env.REMOVE_BG_API_KEY;
  const value = String(raw || '').trim();
  return value || null;
}

function extractRemoveBgErrorMessage(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const errors = Array.isArray(payload.errors) ? payload.errors : [];
  for (const error of errors) {
    const title = String(error?.title || '').trim();
    const detail = String(error?.detail || '').trim();
    if (title && detail) return `${title}: ${detail}`;
    if (title) return title;
    if (detail) return detail;
  }
  return null;
}

function parseRemoveBgJsonSafely(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function withTimeout(promise, timeoutMs, label) {
  let timeout = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}

async function convertImageToPngRgba(buffer, contentType, maxDimension) {
  const extension = extensionFromMime(contentType);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'settro-brand-logo-'));
  const inputPath = path.join(tempDir, `logo-input.${extension}`);
  const outputPath = path.join(tempDir, 'logo-output.png');

  try {
    await fs.writeFile(inputPath, buffer);
    await runFfmpeg([
      '-hide_banner',
      '-nostdin',
      '-y',
      '-i',
      inputPath,
      '-vf',
      `scale='if(gt(iw,${maxDimension}),${maxDimension},iw)':'if(gt(ih,${maxDimension}),${maxDimension},ih)':force_original_aspect_ratio=decrease`,
      '-pix_fmt',
      'rgba',
      '-frames:v',
      '1',
      '-f',
      'image2',
      outputPath,
    ]);

    const normalized = await fs.readFile(outputPath);
    if (!normalized.length) {
      throw new Error('Logo normalization produced empty output');
    }
    if (normalized.length > MAX_PROCESSED_IMAGE_BYTES) {
      throw new Error('Normalized logo exceeds size limit');
    }
    return {
      buffer: normalized,
      contentType: 'image/png',
      extension: 'png',
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function inspectImageBuffer(buffer, contentType) {
  const extension = extensionFromMime(contentType);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'settro-brand-logo-inspect-'));
  const inputPath = path.join(tempDir, `inspect-input.${extension}`);

  try {
    await fs.writeFile(inputPath, buffer);

    const probeResult = await runFfprobe([
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,pix_fmt',
      '-of',
      'json',
      inputPath,
    ]);
    const probeJson = JSON.parse(String(probeResult.stdout || '{}'));
    const stream = Array.isArray(probeJson?.streams) ? probeJson.streams[0] : null;
    const width = Number.parseInt(String(stream?.width || ''), 10);
    const height = Number.parseInt(String(stream?.height || ''), 10);
    const pixFmt = String(stream?.pix_fmt || '').toLowerCase();

    let alphaAverage = null;
    let alphaHasNonOpaquePixels = false;
    try {
      const alphaResult = await runFfmpeg([
        '-hide_banner',
        '-nostdin',
        '-i',
        inputPath,
        '-vf',
        'alphaextract',
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'gray',
        '-',
      ], { encoding: 'buffer' });
      const alphaPlane = Buffer.isBuffer(alphaResult.stdout)
        ? alphaResult.stdout
        : Buffer.from(alphaResult.stdout || '');

      if (alphaPlane.length > 0) {
        let sum = 0;
        let nonOpaquePixels = 0;
        for (let index = 0; index < alphaPlane.length; index += 1) {
          const value = alphaPlane[index];
          sum += value;
          if (value < 255) nonOpaquePixels += 1;
        }
        alphaAverage = sum / alphaPlane.length;
        alphaHasNonOpaquePixels = nonOpaquePixels > 0;
      }
    } catch {
      alphaAverage = null;
      alphaHasNonOpaquePixels = false;
    }

    return {
      width,
      height,
      pixFmt,
      alphaAverage,
      hasAlphaChannel: pixFmt.includes('a') || alphaHasNonOpaquePixels,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

function buildDataUrl(buffer, contentType) {
  return `data:${contentType || 'image/png'};base64,${buffer.toString('base64')}`;
}

async function ensureImageIsUsableForOverlay(buffer, contentType, { requireTransparency = false } = {}) {
  if (!buffer?.length) {
    throw new Error('Processed logo buffer is empty');
  }

  const inspection = await inspectImageBuffer(buffer, contentType);
  if (!Number.isFinite(inspection.width) || !Number.isFinite(inspection.height) || inspection.width <= 0 || inspection.height <= 0) {
    throw new Error('Processed logo dimensions are invalid');
  }
  if (inspection.width > 6000 || inspection.height > 6000) {
    throw new Error('Processed logo dimensions exceed safety bounds');
  }

  if (inspection.hasAlphaChannel && Number.isFinite(inspection.alphaAverage) && inspection.alphaAverage < MIN_NON_TRANSPARENT_ALPHA_AVG) {
    throw new Error('Processed logo appears effectively empty');
  }

  if (requireTransparency) {
    const isTransparent = inspection.hasAlphaChannel && Number.isFinite(inspection.alphaAverage) && inspection.alphaAverage < 254.5;
    if (!isTransparent) {
      throw new Error('Processed logo lost transparency');
    }
  }
}

async function prepareLogoForProcessing(buffer, contentType) {
  if (!isSvgContentType(contentType)) {
    return {
      buffer,
      contentType,
    };
  }

  const rasterized = await convertImageToPngRgba(
    buffer,
    contentType,
    REPLICATE_RASTERIZE_MAX_DIMENSION
  );
  return {
    buffer: rasterized.buffer,
    contentType: rasterized.contentType,
  };
}

async function removeBackgroundWithRemoveBg({
  imageBuffer,
  mimeType,
  apiKey = getRemoveBgApiKey(),
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    throw new Error('remove.bg API key is not configured');
  }
  if (!imageBuffer?.length) {
    throw new Error('remove.bg input logo is empty');
  }
  if (imageBuffer.length > MAX_PROCESSED_IMAGE_BYTES) {
    throw new Error('remove.bg input logo exceeds size limit');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REMOVE_BG_TIMEOUT_MS);
  try {
    const formData = new FormData();
    formData.append(
      'image_file',
      new Blob([imageBuffer], { type: mimeType || 'image/png' }),
      `logo-input.${extensionFromMime(mimeType)}`
    );
    formData.append('size', 'auto');
    formData.append('format', 'png');

    const response = await fetchImpl(REMOVE_BG_API_URL, {
      method: 'POST',
      headers: {
        'X-Api-Key': apiKey,
      },
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      const json = parseRemoveBgJsonSafely(errorText);
      const detail = extractRemoveBgErrorMessage(json);
      throw new Error(detail || `remove.bg request failed (${response.status})`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const outputBuffer = Buffer.from(arrayBuffer);
    if (!outputBuffer.length) {
      throw new Error('remove.bg returned empty logo output');
    }
    if (outputBuffer.length > MAX_PROCESSED_IMAGE_BYTES) {
      throw new Error('remove.bg output exceeds size limit');
    }

    return {
      buffer: outputBuffer,
      contentType: 'image/png',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function upscaleWithReplicateGoogle({
  imageBuffer,
  mimeType,
  upscaleFactor,
  compressionQuality,
}) {
  const config = getReplicatePipelineConfig();
  if (!config.apiToken) {
    throw new Error('Replicate API token is not configured');
  }
  if (!imageBuffer?.length) {
    throw new Error('Google upscaler input logo is empty');
  }
  if (imageBuffer.length > config.maxInputBytes) {
    throw new Error('Google upscaler input logo exceeds size limit');
  }

  const prediction = await runReplicatePredictionSync({
    modelOwner: config.upscalerModel.owner,
    modelName: config.upscalerModel.name,
    version: config.upscalerVersion,
    input: {
      image: buildDataUrl(imageBuffer, mimeType || 'image/png'),
      upscale_factor: upscaleFactor || config.upscaleFactor,
      compression_quality: parsePositiveInt(compressionQuality, config.compressionQuality),
    },
    apiToken: config.apiToken,
    waitSeconds: config.waitSeconds,
    cancelAfter: config.cancelAfter,
    stageTimeoutMs: config.stageTimeoutMs,
    maxRetries: 1,
  });

  const status = String(prediction?.status || '').toLowerCase();
  if (!['succeeded', 'successful'].includes(status)) {
    throw new Error(
      String(prediction?.error || `Google upscaler did not succeed (status=${status || 'unknown'})`)
    );
  }

  const outputUri = extractReplicateOutputUri(prediction?.output);
  if (!outputUri) {
    throw new Error('Google upscaler returned no output URL');
  }

  const downloaded = await downloadReplicateOutputUri({
    outputUri,
    maxOutputBytes: config.maxOutputBytes,
  });

  return {
    buffer: downloaded.buffer,
    contentType: downloaded.contentType,
    outputUri: downloaded.outputUri,
  };
}

async function processLogoWithBackgroundRemovalChain(inputBuffer, contentType, overrides = {}) {
  const replicateConfig = overrides.replicateConfig || getReplicatePipelineConfig();
  const geminiConfig = overrides.geminiConfig || getGeminiNanoBananaConfig();
  const nanoBananaStageTimeoutMs = parsePositiveInt(
    overrides.nanoBananaStageTimeoutMs,
    getNanoBananaTotalStageTimeoutMs(geminiConfig)
  );
  const removeBgStageTimeoutMs = parsePositiveInt(overrides.removeBgTimeoutMs, REMOVE_BG_TIMEOUT_MS);
  const requestedChainTimeoutMs = parsePositiveInt(
    overrides.chainTimeoutMs,
    parsePositiveInt(process.env.REPLICATE_CHAIN_TIMEOUT_MS, REPLICATE_CHAIN_TIMEOUT_MS)
  );
  const minimumRequiredChainTimeoutMs =
    nanoBananaStageTimeoutMs +
    replicateConfig.stageTimeoutMs +
    (removeBgStageTimeoutMs * 2) +
    1000;
  const chainTimeoutMs = Math.max(requestedChainTimeoutMs, minimumRequiredChainTimeoutMs);
  const chainDeadline = Date.now() + chainTimeoutMs;
  const remainingChainMs = () => Math.max(1, chainDeadline - Date.now());
  const runWithTimeout = overrides.withTimeoutFn || withTimeout;
  const prepareLogoInput = overrides.prepareLogoForProcessingFn || prepareLogoForProcessing;
  const ensureUsable = overrides.ensureImageIsUsableForOverlayFn || ensureImageIsUsableForOverlay;
  const nanoUpscale = overrides.nanoUpscaleFn || upscaleWithNanoBananaImage;
  const replicateUpscale = overrides.replicateUpscaleFn || upscaleWithReplicateGoogle;
  const removeBg = overrides.removeBackgroundWithRemoveBgFn || removeBackgroundWithRemoveBg;

  const preparedInput = await prepareLogoInput(inputBuffer, contentType);
  const originalFallback = {
    buffer: preparedInput.buffer,
    contentType: preparedInput.contentType,
    sourceStage: 'original',
  };

  let removeBgInput = {
    buffer: preparedInput.buffer,
    contentType: preparedInput.contentType,
    stage: 'original',
  };
  let upscalePrimary = 'original';

  try {
    const nanoBananaOutput = await runWithTimeout(
      nanoUpscale({
        imageBuffer: preparedInput.buffer,
        mimeType: preparedInput.contentType,
        prompt: NANO_BANANA_UPSCALE_PROMPT,
        config: geminiConfig,
      }),
      Math.min(remainingChainMs(), nanoBananaStageTimeoutMs),
      'Nano Banana upscale stage'
    );

    await ensureUsable(nanoBananaOutput.buffer, nanoBananaOutput.contentType, {
      requireTransparency: false,
    });

    removeBgInput = {
      buffer: nanoBananaOutput.buffer,
      contentType: nanoBananaOutput.contentType,
      stage: 'nano_banana',
    };
    upscalePrimary = 'nano_banana';
  } catch (nanoError) {
    logger.warn('[BrandLogo] Nano Banana upscale failed; trying Replicate fallback', {
      reason: String(nanoError?.message || nanoError || 'unknown Nano Banana error'),
    });

    try {
      const replicateOutput = await runWithTimeout(
        replicateUpscale({
          imageBuffer: preparedInput.buffer,
          mimeType: preparedInput.contentType,
          upscaleFactor: replicateConfig.upscaleFactor,
          compressionQuality: replicateConfig.compressionQuality,
        }),
        Math.min(remainingChainMs(), replicateConfig.stageTimeoutMs),
        'Replicate Google upscaler fallback stage'
      );

      await ensureUsable(replicateOutput.buffer, replicateOutput.contentType, {
        requireTransparency: false,
      });

      removeBgInput = {
        buffer: replicateOutput.buffer,
        contentType: replicateOutput.contentType,
        stage: 'upscaled',
      };
      upscalePrimary = 'replicate';
    } catch (replicateError) {
      logger.warn('[BrandLogo] Replicate fallback upscaler failed; trying remove.bg on original logo', {
        reason: String(replicateError?.message || replicateError || 'unknown replicate upscaler error'),
      });
    }
  }

  try {
    const removeBgResult = await runWithTimeout(
      removeBg({
        imageBuffer: removeBgInput.buffer,
        mimeType: removeBgInput.contentType,
      }),
      Math.min(remainingChainMs(), removeBgStageTimeoutMs),
      'remove.bg background removal stage'
    );

    await ensureUsable(removeBgResult.buffer, removeBgResult.contentType, {
      requireTransparency: true,
    });

    return {
      buffer: removeBgResult.buffer,
      contentType: removeBgResult.contentType,
      sourceStage:
        removeBgInput.stage === 'nano_banana'
          ? 'nano_banana_remove_bg'
          : removeBgInput.stage === 'upscaled'
            ? 'upscaled_remove_bg'
            : 'remove_bg',
      upscalePrimary,
    };
  } catch (error) {
    const firstErrorReason = String(error?.message || error || 'unknown remove.bg error');

    if (removeBgInput.stage !== 'original') {
      try {
        const removeBgRetryOnOriginal = await runWithTimeout(
          removeBg({
            imageBuffer: preparedInput.buffer,
            mimeType: preparedInput.contentType,
          }),
          Math.min(remainingChainMs(), removeBgStageTimeoutMs),
          'remove.bg background removal retry stage'
        );

        await ensureUsable(
          removeBgRetryOnOriginal.buffer,
          removeBgRetryOnOriginal.contentType,
          {
            requireTransparency: true,
          }
        );

        return {
          buffer: removeBgRetryOnOriginal.buffer,
          contentType: removeBgRetryOnOriginal.contentType,
          sourceStage: 'remove_bg',
          upscalePrimary,
        };
      } catch (retryError) {
        logger.warn('[BrandLogo] remove.bg retry on original logo failed; using original logo', {
          firstReason: firstErrorReason,
          retryReason: String(retryError?.message || retryError || 'unknown remove.bg retry error'),
        });
        return {
          ...originalFallback,
          upscalePrimary,
        };
      }
    }

    logger.warn('[BrandLogo] remove.bg background removal failed; using original logo', {
      reason: firstErrorReason,
    });
    return {
      ...originalFallback,
      upscalePrimary,
    };
  }
}

async function normalizeLogoAsset(buffer, contentType) {
  try {
    const normalized = await convertImageToPngRgba(
      buffer,
      contentType,
      LOGO_NORMALIZE_MAX_DIMENSION
    );
    await ensureImageIsUsableForOverlay(normalized.buffer, normalized.contentType);
    return normalized;
  } catch (error) {
    const message = String(error?.message || error || 'unknown');
    if (
      String(contentType || '').includes('png') &&
      buffer.length <= MAX_PROCESSED_IMAGE_BYTES
    ) {
      logger.warn('[BrandLogo] PNG normalization failed; using original png buffer', {
        reason: message,
      });
      return {
        buffer,
        contentType: 'image/png',
        extension: 'png',
      };
    }
    throw new Error(`Failed to normalize logo image: ${message}`);
  }
}

async function uploadLogoBuffer(restaurantId, assetBuffer, contentType) {
  const supabase = getSupabaseAdmin();
  const sanitizedExtension = 'png';
  const sanitizedContentType = 'image/png';
  const pathKey = `${restaurantId}/logo/current.${sanitizedExtension}`;

  await ensureBrandAssetBucket(supabase);

  let upload = await uploadLogoAssetToBrandBucket(
    supabase,
    pathKey,
    assetBuffer,
    contentType || sanitizedContentType
  );
  if (upload.error && isBucketMissingError(upload.error)) {
    brandAssetBucketReady = false;
    await ensureBrandAssetBucket(supabase);
    upload = await uploadLogoAssetToBrandBucket(
      supabase,
      pathKey,
      assetBuffer,
      contentType || sanitizedContentType
    );
  }

  if (upload.error) {
    throw new Error(`Failed to upload brand logo: ${upload.error.message}`);
  }

  let signed = await supabase.storage
    .from(BRAND_ASSET_BUCKET)
    .createSignedUrl(pathKey, SIGNED_URL_TTL_SECONDS);
  if (signed.error && isBucketMissingError(signed.error)) {
    brandAssetBucketReady = false;
    await ensureBrandAssetBucket(supabase);
    signed = await supabase.storage
      .from(BRAND_ASSET_BUCKET)
      .createSignedUrl(pathKey, SIGNED_URL_TTL_SECONDS);
  }

  if (signed.error) {
    throw new Error(`Failed to create brand logo signed URL: ${signed.error.message}`);
  }

  return {
    path: pathKey,
    signedUrl: signed.data?.signedUrl || null,
  };
}

export async function resolveAndStoreBrandLogo({
  restaurantId,
  websiteUrl,
  html,
  fallbackCandidates = [],
}) {
  const htmlCandidates = extractLogoCandidatesFromHtml(html, websiteUrl);
  const candidateMap = new Map();

  for (const candidate of htmlCandidates) {
    candidateMap.set(candidate.url.toLowerCase(), candidate);
  }

  for (const candidateUrl of fallbackCandidates) {
    const normalized = resolveAssetUrl(websiteUrl, candidateUrl);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!candidateMap.has(key)) {
      candidateMap.set(key, {
        url: normalized,
        reasons: ['legacy-fallback'],
        score: scoreLogoCandidate(normalized, ['legacy-fallback']),
      });
    }
  }

  const orderedCandidates = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score);
  const viableCandidates = orderedCandidates.filter((candidate) => candidate.score >= MIN_LOGO_CANDIDATE_SCORE);

  let lastError = 'No high-confidence logo candidate found';
  let deferredOriginalSelection = null;
  if (viableCandidates.length === 0) {
    return {
      status: 'failed',
      brandLogoPath: null,
      brandLogoSourceUrl: null,
      brandLogoUrl: null,
      brandLogoError: lastError,
    };
  }

  for (const candidate of viableCandidates) {
    try {
      const safeUrl = await assertSafePublicUrl(candidate.url);
      const downloaded = await fetchImageBuffer(safeUrl);
      const processed = await processLogoWithBackgroundRemovalChain(
        downloaded.buffer,
        downloaded.contentType
      );
      logger.info('[BrandLogo] Logo processing stage selected', {
        restaurantId,
        candidate: candidate.url,
        sourceStage: processed.sourceStage,
        upscalePrimary: processed.upscalePrimary || 'original',
      });

      if (processed.sourceStage === 'original') {
        if (!deferredOriginalSelection) {
          deferredOriginalSelection = {
            restaurantId,
            safeUrl,
            processed,
          };
          logger.info('[BrandLogo] Deferring original-stage candidate while searching for processed variant', {
            restaurantId,
            candidate: candidate.url,
          });
        }
        continue;
      }

      const normalizedAsset = await normalizeLogoAsset(
        processed.buffer,
        processed.contentType
      );
      const uploaded = await uploadLogoBuffer(
        restaurantId,
        normalizedAsset.buffer,
        normalizedAsset.contentType
      );

      return {
        status: 'ready',
        brandLogoPath: uploaded.path,
        brandLogoSourceUrl: safeUrl,
        brandLogoUrl: uploaded.signedUrl,
        brandLogoError: null,
      };
    } catch (error) {
      lastError = String(error?.message || error || 'unknown logo pipeline error');
      logger.warn('[BrandLogo] Candidate failed', {
        restaurantId,
        candidate: candidate.url,
        reason: lastError,
      });
    }
  }

  if (deferredOriginalSelection) {
    const normalizedAsset = await normalizeLogoAsset(
      deferredOriginalSelection.processed.buffer,
      deferredOriginalSelection.processed.contentType
    );
    const uploaded = await uploadLogoBuffer(
      deferredOriginalSelection.restaurantId,
      normalizedAsset.buffer,
      normalizedAsset.contentType
    );

    logger.info('[BrandLogo] Falling back to deferred original-stage logo candidate', {
      restaurantId,
      candidate: deferredOriginalSelection.safeUrl,
    });

    return {
      status: 'ready',
      brandLogoPath: uploaded.path,
      brandLogoSourceUrl: deferredOriginalSelection.safeUrl,
      brandLogoUrl: uploaded.signedUrl,
      brandLogoError: null,
    };
  }

  return {
    status: 'failed',
    brandLogoPath: null,
    brandLogoSourceUrl: null,
    brandLogoUrl: null,
    brandLogoError: lastError,
  };
}

export const __brandLogoTest = {
  processLogoWithBackgroundRemovalChain,
};

function decodeDataUrlImage(dataUrl) {
  const value = String(dataUrl || '').trim();
  const match = value.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid logo image payload');
  }

  const contentType = match[1].toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw new Error('Logo payload must be an image');
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) {
    throw new Error('Logo payload is empty');
  }
  if (buffer.length > MAX_MANUAL_UPLOAD_IMAGE_BYTES) {
    throw new Error('Logo payload exceeds size limit');
  }

  return { buffer, contentType };
}

export async function storeUploadedBrandLogo({ restaurantId, logoDataUrl }) {
  const decoded = decodeDataUrlImage(logoDataUrl);
  const normalizedAsset = await normalizeLogoAsset(
    decoded.buffer,
    decoded.contentType
  );
  const uploaded = await uploadLogoBuffer(
    restaurantId,
    normalizedAsset.buffer,
    normalizedAsset.contentType
  );

  return {
    status: 'ready',
    brandLogoPath: uploaded.path,
    brandLogoSourceUrl: 'manual_upload',
    brandLogoUrl: uploaded.signedUrl,
    brandLogoError: null,
  };
}

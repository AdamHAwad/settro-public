import dns from 'node:dns/promises';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from './db.js';
import {
  buildWebsiteCrawlRequestQueueName,
  createFreshWebsiteCrawlRequestQueue,
  dropWebsiteCrawlRequestQueue,
} from './crawlee-request-queue.js';
import logger from './logger.js';
import {
  applyVerifiedFoodSelection,
  buildActivationImageCandidates,
  classifyLinkCollections,
  extractImageUrlsFromCssValue,
  extractImgCandidatesFromHtml,
  extractJsonLdImageCandidatesFromHtml,
  extractLinkIconCandidatesFromHtml,
  extractMetaImageCandidatesFromHtml,
  extractPictureImageCandidatesFromHtml,
  extractRobotsDirectives,
  filterDiscoveredHtmlPageUrls,
  normalizeHtmlPageUrl,
  normalizeRootUrl,
  normalizeWebsiteUrlInput,
  parseSitemapXml,
  rankAssetCandidates,
  scoreFoodCandidate,
  scoreLogoCandidate,
} from './website-crawl-parser.js';

const USER_AGENT = 'Mozilla/5.0 (compatible; SettroBot/1.0; +https://settro.com)';
const ROOT_RESPONSE_MAX_BYTES = 1.5 * 1024 * 1024;
const SITEMAP_RESPONSE_MAX_BYTES = 2 * 1024 * 1024;
const BRAND_TEXT_MAX_CHARS = 15_000;
const MAX_SITEMAP_FETCHES = 6;
const MAX_ATTEMPTS = Math.max(1, Number(process.env.WEBSITE_CRAWL_MAX_ATTEMPTS || 3));
const STALE_RUNNING_SECONDS = Math.max(
  120,
  Math.ceil(Number(process.env.WEBSITE_CRAWL_STALE_RUNNING_MS || 120_000) / 1000),
);
const DEFAULT_LIMITS = {
  maxPages: 25,
  maxDiscoveryDepth: 2,
  maxConcurrency: 2,
  maxDurationMs: 90_000,
};

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_OPENROUTER_TEXT_MODEL = 'openai/gpt-4.1-mini';
const DEFAULT_WEBSITE_ASSET_AI_MODEL = 'google/gemini-3.1-flash-lite-preview';
const DEFAULT_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS = 25;
const DEFAULT_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES = 25;
const ONBOARDING_EARLY_UNLOCK_FOOD_CANDIDATE_COUNT = 6;
const BRAND_EXTRACTION_MODEL =
  String(process.env.AGENCY_WEBSITE_CRAWL_TEXT_MODEL || process.env.OPENROUTER_MODEL || '').trim() ||
  DEFAULT_OPENROUTER_TEXT_MODEL;

function normalizeCsvEntries(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getWebsiteCrawlAssetAiConfig() {
  const primaryModel =
    String(
      process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL ||
      process.env.AGENCY_WEBSITE_ASSET_AI_MODEL ||
      process.env.OPENROUTER_MODEL ||
      '',
    ).trim() || DEFAULT_WEBSITE_ASSET_AI_MODEL;
  const fallbackModels = [...new Set(
    normalizeCsvEntries(process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS),
  )].filter((entry) => entry !== primaryModel);
  const galleryMaxAttempts = Math.max(
    1,
    Math.min(
      25,
      Number(process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS || DEFAULT_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS),
    ),
  );
  const galleryMaxMatches = Math.max(
    1,
    Math.min(
      25,
      Number(process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES || DEFAULT_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES),
    ),
  );

  return {
    apiUrl: OPENROUTER_API_URL,
    primaryModel,
    fallbackModels,
    galleryMaxAttempts,
    galleryMaxMatches,
  };
}

class CrawlTimeoutError extends Error {
  constructor(message = 'Website crawl timed out') {
    super(message);
    this.name = 'CrawlTimeoutError';
    this.code = 'crawl_timed_out';
  }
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

async function assertSafePublicUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();

  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Unsafe website URL host');
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    throw new Error('Unsafe website URL IP address');
  }

  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  for (const record of records) {
    if (record?.address && isPrivateIp(record.address)) {
      throw new Error('Unsafe website URL resolves to private network');
    }
  }

  return parsed.toString();
}

function nowIso() {
  return new Date().toISOString();
}

function safeJsonObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.parse(JSON.stringify(value));
  }
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function mergeObject(target, patch) {
  return {
    ...(target && typeof target === 'object' ? target : {}),
    ...(patch && typeof patch === 'object' ? patch : {}),
  };
}

function buildJobLogMeta(job, extra = {}) {
  return {
    correlation_id: job.correlation_id || null,
    website_crawl_job_id: job.id,
    restaurant_id: job.restaurant_id,
    purpose: job.purpose,
    ...extra,
  };
}

function buildWebsiteCrawlMeta(job, crawlSummary, safeUrl, stagehandResult) {
  return {
    provider: 'crawlee_playwright',
    purpose: job.purpose,
    correlation_id: job.correlation_id,
    website_crawl_job_id: job.id,
    stagehand_invoked: stagehandResult.invoked,
    stagehand_reason: stagehandResult.reason,
    pages_crawled: crawlSummary.pageResults.length,
    normalized_root_url: safeUrl,
  };
}

function buildWebsiteCrawlResultJson({
  job,
  status,
  brandData,
  websiteUrl,
  activation,
  logoUrl = null,
  heroImages = [],
  brandLogoStatus = undefined,
  brandLogoUrl = undefined,
  brandLogoPath = undefined,
  brandLogoSourceUrl = undefined,
  brandLogoError = undefined,
}) {
  const resultJson = {
    jobId: job.id,
    status,
    brandData,
    website_url: websiteUrl,
    food_image_candidates: activation.food_image_candidates,
    fallback_image_candidates: activation.fallback_image_candidates,
    image_scan_summary: activation.image_scan_summary,
    logoUrl,
    heroImages,
  };

  if (brandLogoStatus !== undefined) {
    resultJson.brand_logo_status = brandLogoStatus;
  }
  if (brandLogoUrl !== undefined) {
    resultJson.brand_logo_url = brandLogoUrl;
  }
  if (brandLogoPath !== undefined) {
    resultJson.brand_logo_path = brandLogoPath;
  }
  if (brandLogoSourceUrl !== undefined) {
    resultJson.brand_logo_source_url = brandLogoSourceUrl;
  }
  if (brandLogoError !== undefined) {
    resultJson.brand_logo_error = brandLogoError;
  }

  return resultJson;
}

async function persistWebsiteCrawlActivationSnapshot({
  job,
  restaurant,
  websiteUrl,
  scrapedBrandData,
  businessName = null,
  diagnostics,
  resultJson,
}) {
  await query(
    `UPDATE restaurants
     SET existing_website_url = $2,
         scraped_brand_data = $3::jsonb,
         dba_name = CASE
           WHEN COALESCE(dba_name, '') = '' AND COALESCE($4, '') <> '' THEN $4
           ELSE dba_name
         END,
         updated_at = NOW()
     WHERE id = $1`,
    [
      restaurant.id,
      websiteUrl,
      JSON.stringify(scrapedBrandData),
      String(businessName || '').trim() || null,
    ],
  );

  await flushJobRecord(job.id, diagnostics, {
    resultJson,
  });
}

function buildPurposeConfig(purpose) {
  const normalizedPurpose = String(purpose || 'activation_assets').trim() || 'activation_assets';
  return {
    purpose: normalizedPurpose,
    ...DEFAULT_LIMITS,
  };
}

async function readResponseTextWithinLimit(response, maxBytes) {
  const contentLength = Number.parseInt(String(response.headers.get('content-length') || ''), 10);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error('Response body exceeded safe size limit');
  }

  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('Response body exceeded safe size limit');
    }
    return text;
  }

  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = value || new Uint8Array();
    totalBytes += chunk.byteLength;
    if (totalBytes > maxBytes) {
      throw new Error('Response body exceeded safe size limit');
    }
    text += decoder.decode(chunk, { stream: true });
  }

  text += decoder.decode();
  return text;
}

function isHtmlLikeContentType(contentType) {
  const normalized = String(contentType || '').toLowerCase();
  if (!normalized) return true;
  return (
    normalized.includes('text/html') ||
    normalized.includes('application/xhtml+xml') ||
    normalized.includes('application/xml') ||
    normalized.includes('text/plain')
  );
}

async function fetchTextResponse(url, {
  timeoutMs = 10_000,
  maxBytes = ROOT_RESPONSE_MAX_BYTES,
  accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
} = {}) {
  const safeUrl = await assertSafePublicUrl(url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(safeUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`Fetch failed: ${response.status}`);
  }

  await assertSafePublicUrl(response.url || safeUrl);

  return {
    response,
    text: await readResponseTextWithinLimit(response, maxBytes),
  };
}

export function buildFlushJobRecordUpdate(jobId, diagnostics, patch = {}) {
  const columns = ['diagnostics_json = $1::jsonb', 'updated_at = NOW()'];
  const values = [JSON.stringify(diagnostics || {})];

  if (patch.status) {
    columns.push(`status = $${values.length + 1}`);
    values.push(patch.status);
  }
  if (patch.errorCode !== undefined) {
    columns.push(`error_code = $${values.length + 1}`);
    values.push(patch.errorCode);
  }
  if (patch.errorMessage !== undefined) {
    columns.push(`error_message = $${values.length + 1}`);
    values.push(patch.errorMessage);
  }
  if (patch.resultJson !== undefined) {
    columns.push(`result_json = $${values.length + 1}::jsonb`);
    values.push(patch.resultJson ? JSON.stringify(patch.resultJson) : null);
  }
  if (patch.finishedAt !== undefined) {
    columns.push(`finished_at = $${values.length + 1}`);
    values.push(patch.finishedAt);
  }

  values.push(jobId);
  return {
    text: `UPDATE website_crawl_jobs
           SET ${columns.join(', ')}
           WHERE id = $${values.length}`,
    values,
  };
}

async function flushJobRecord(jobId, diagnostics, patch = {}) {
  const statement = buildFlushJobRecordUpdate(jobId, diagnostics, patch);
  try {
    await query(statement.text, statement.values);
  } catch (error) {
    logger.error('website_crawl_job_flush_failed', {
      website_crawl_job_id: jobId,
      progress_phase: diagnostics?.progress?.phase || null,
      patch_status: patch.status || null,
      has_error_code: patch.errorCode !== undefined,
      has_error_message: patch.errorMessage !== undefined,
      has_result_json: patch.resultJson !== undefined,
      has_finished_at: patch.finishedAt !== undefined,
      error: error?.message || 'website_crawl_job_flush_failed',
    });
    throw error;
  }
}

function createJobDiagnostics(job) {
  const diagnostics = mergeObject(safeJsonObject(job.diagnostics_json), {
    correlation_id: job.correlation_id,
    website_crawl_job_id: job.id,
    restaurant_id: job.restaurant_id,
    purpose: job.purpose,
  });
  diagnostics.progress = mergeObject(diagnostics.progress, {
    phase: 'queued',
    pages_crawled: 0,
    page_queue_count: 0,
    stagehand_invoked: false,
    updated_at: nowIso(),
  });
  diagnostics.discovery = mergeObject(diagnostics.discovery, {
    robots_fetched: false,
    sitemap_present: false,
    sitemap_url_count: 0,
    blocked_by_robots_count: 0,
    skipped_urls: [],
    pages_crawled: 0,
  });
  diagnostics.render = mergeObject(diagnostics.render, {
    pages: [],
  });
  diagnostics.ranking = mergeObject(diagnostics.ranking, {});
  diagnostics.stagehand = mergeObject(diagnostics.stagehand, {
    invoked: false,
    pages: [],
    actions_executed: [],
    calls: 0,
  });
  diagnostics.output = mergeObject(diagnostics.output, {});
  return diagnostics;
}

async function runBrandLogoPipeline({ restaurantId, websiteUrl, logoUrl, correlationId }) {
  const backendBaseUrl = String(
    process.env.SETTRO_API_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    process.env.BASE_URL ||
    '',
  ).trim();
  const internalApiKey = String(process.env.INTERNAL_API_KEY || '').trim();

  if (!backendBaseUrl || !internalApiKey || !logoUrl) {
    return {
      status: 'failed',
      brandLogoPath: null,
      brandLogoSourceUrl: null,
      brandLogoUrl: null,
      brandLogoError: logoUrl ? 'Brand-logo pipeline unavailable' : 'No logo candidate found',
    };
  }

  const response = await fetch(`${backendBaseUrl.replace(/\/+$/, '')}/onboarding/internal/brand-logo/process`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${internalApiKey}`,
      'Content-Type': 'application/json',
      'x-correlation-id': correlationId,
    },
    body: JSON.stringify({
      restaurantId,
      websiteUrl,
      selectedLogoUrl: logoUrl,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      status: 'failed',
      brandLogoPath: null,
      brandLogoSourceUrl: null,
      brandLogoUrl: null,
      brandLogoError: String(payload?.error || `Brand-logo pipeline failed (${response.status})`),
    };
  }

  return {
    status: String(payload?.brand_logo_status || 'failed'),
    brandLogoPath: payload?.brand_logo_path || null,
    brandLogoSourceUrl: payload?.brand_logo_source_url || null,
    brandLogoUrl: payload?.brand_logo_url || null,
    brandLogoError: payload?.brand_logo_error || null,
  };
}

function buildImageRolePrompt(role) {
  if (role === 'logo') {
    return 'Return is_match=true only if the primary subject of this image is a restaurant logo, wordmark, or brand mark. Return false if the main subject is food, an interior, an exterior, a menu, signage, or any other scene.';
  }
  if (role === 'restaurant_interior') {
    return 'Return is_match=true only if the primary subject of this image is an indoor, customer-visible restaurant interior or service-space scene. Incidental signage, branding, or window text does not disqualify the image if the dining room or service space is still the clear primary subject. Return false if food, a logo, an exterior/storefront, patio, kitchen, bathroom, or menu is the primary subject.';
  }
  return 'Return is_match=true only if the primary subject of this image is a prepared restaurant menu item shown as the clear hero subject in an intentionally composed food photo suitable for restaurant marketing. Accept plated dishes, pastries, desserts, or prepared drinks only when the menu item itself is the sole visual focus. Incidental tableware, background decor, or small brand text does not disqualify the image if the menu item is still the clear primary subject. Return false for packaged or branded beverage/product shots, display-case or buffet/tray scenes, documentary snapshots, and any image where the food or drink is not intentionally framed as the hero. Return false if an interior, logo, menu, packaging, storefront, or people-focused scene is the primary subject.';
}

function getImageRoleVerificationThreshold(role) {
  return role === 'logo'
    ? 0.52
    : role === 'restaurant_interior'
      ? 0.6
      : 0.62;
}

export function buildWebsiteCrawlImageVerificationPayload({ imageUrl, role, restaurant }) {
  const assetAi = getWebsiteCrawlAssetAiConfig();
  const rolePrompt = buildImageRolePrompt(role);
  const restaurantName =
    restaurant?.dba_name ||
    restaurant?.legal_business_name ||
    restaurant?.name ||
    'Unknown';
  const payload = {
    model: assetAi.primaryModel,
    temperature: 0,
    max_tokens: 220,
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'image_role_verdict',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            is_match: {
              type: 'boolean',
              description: 'True only when the requested role is the clear primary subject of the image.',
            },
            confidence: {
              type: 'number',
              description: 'Confidence from 0 to 1 for the role judgment.',
            },
            primary_subject: {
              type: 'string',
              enum: [
                'food',
                'restaurant_interior',
                'logo_or_wordmark',
                'exterior_or_storefront',
                'menu_or_text',
                'mixed_or_ambiguous',
              ],
              description:
                'Choose the single best primary subject category for the image. Use restaurant_interior when the dining room or customer-visible service space is the main subject, even if incidental branding or window text appears.',
            },
            has_incidental_text_or_branding: {
              type: 'boolean',
              description:
                'True only when minor signage, labels, or branding appears incidentally in the frame but is not the main subject.',
            },
            reason: {
              type: 'string',
              description: 'Brief explanation of why the image did or did not match the requested role.',
            },
          },
          required: [
            'is_match',
            'confidence',
            'primary_subject',
            'has_incidental_text_or_branding',
            'reason',
          ],
          additionalProperties: false,
        },
      },
    },
    messages: [
      {
        role: 'system',
        content:
          'Classify restaurant website images with strict binary precision. Mark is_match=true only when the requested role is the sole primary subject of the image. Mixed scenes, ambiguous frames, or images that materially contain excluded categories must return false. Return schema JSON only.',
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Restaurant: ${restaurantName}\nTask: ${rolePrompt}`,
          },
          {
            type: 'image_url',
            image_url: { url: imageUrl, detail: 'high' },
          },
        ],
      },
    ],
  };

  if (assetAi.fallbackModels.length > 0) {
    payload.models = assetAi.fallbackModels;
  }

  return payload;
}

export async function verifyWebsiteCrawlImageRoleWithAi(imageUrl, role, restaurant, context = {}) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || !imageUrl) {
    return { isMatch: false, confidence: 0, reason: 'missing_ai_or_image' };
  }

  const assetAi = getWebsiteCrawlAssetAiConfig();
  const requestPayload = buildWebsiteCrawlImageVerificationPayload({
    imageUrl,
    role,
    restaurant,
  });

  try {
    const response = await fetch(assetAi.apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_BASE_URL || process.env.WEB_BASE_URL || 'https://settro.net',
        'X-Title': 'Settro Website Crawl Asset Verifier',
      },
      body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
      return { isMatch: false, confidence: 0, reason: `ai_http_${response.status}` };
    }

    const responsePayload = await response.json();
    const content = responsePayload?.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      return { isMatch: false, confidence: 0, reason: 'ai_empty_response' };
    }
    const parsed = JSON.parse(content);
    const confidenceRaw = Number(parsed?.confidence);
    const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0;
    const rawMatch = Boolean(parsed?.is_match);
    const primarySubject = String(parsed?.primary_subject || '').trim();
    const hasIncidentalTextOrBranding = Boolean(parsed?.has_incidental_text_or_branding);
    const isMatch =
      role === 'logo'
        ? rawMatch && primarySubject === 'logo_or_wordmark'
        : role === 'restaurant_interior'
          ? rawMatch && primarySubject === 'restaurant_interior'
        : rawMatch && primarySubject === 'food';

    return {
      isMatch,
      rawMatch,
      confidence,
      primarySubject,
      hasIncidentalTextOrBranding,
      reason: String(parsed?.reason || '').slice(0, 280),
    };
  } catch (error) {
    logger.warn('website_crawl_ai_verification_failed', {
      ...context,
      image_url: imageUrl,
      role,
      provider: 'openrouter',
      model: assetAi.primaryModel,
      error: error?.message || 'ai_verification_failed',
    });
    return { isMatch: false, confidence: 0, reason: 'ai_exception' };
  }
}

async function verifyWebsiteCrawlCandidate(candidate, role, restaurant, context = {}) {
  const verification = await verifyWebsiteCrawlImageRoleWithAi(candidate.url, role, restaurant, context);
  logger.info('website_crawl_ai_verification', {
    ...context,
    role,
    image_url: candidate.url,
    provider: 'openrouter',
    model: getWebsiteCrawlAssetAiConfig().primaryModel,
    confidence: verification.confidence,
    is_match: verification.isMatch,
    raw_match: verification.rawMatch ?? null,
    primary_subject: verification.primarySubject || null,
    has_incidental_text_or_branding: verification.hasIncidentalTextOrBranding ?? null,
    reason: verification.reason,
  });
  return verification;
}

export async function collectVerifiedWebsiteCrawlCandidates(
  rankedCandidates,
  role,
  restaurant,
  options = {},
  context = {},
) {
  const candidates = Array.isArray(rankedCandidates) ? rankedCandidates : [];
  const threshold = getImageRoleVerificationThreshold(role);
  const maxAttempts = Math.min(
    candidates.length,
    Math.max(1, Number(options.maxAttempts || 1)),
  );
  const maxMatches = Math.max(1, Number(options.maxMatches || 1));
  const minimumFoodCandidateCount = Math.max(
    1,
    Number(options.minimumFoodCandidateCount || 1),
  );
  const verifiedMatches = [];
  const seenUrls = new Set();

  const pushVerifiedMatch = async (candidate, verification) => {
    const url = String(candidate?.url || '').trim();
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    verifiedMatches.push({
      ...candidate,
      verification,
    });
    if (
      verifiedMatches.length >= minimumFoodCandidateCount &&
      typeof options.onVerifiedMatchesChanged === 'function'
    ) {
      await options.onVerifiedMatchesChanged([...verifiedMatches]);
    }
  };

  for (const match of Array.isArray(options.prefilledMatches) ? options.prefilledMatches : []) {
    if (match?.verification?.isMatch && Number(match.verification.confidence || 0) >= threshold) {
      await pushVerifiedMatch(match, match.verification);
      if (verifiedMatches.length >= maxMatches) {
        return verifiedMatches;
      }
    }
  }

  for (let index = 0; index < maxAttempts && verifiedMatches.length < maxMatches; index += 1) {
    const candidate = candidates[index];
    if (!candidate?.url) continue;
    if (seenUrls.has(String(candidate.url).trim())) continue;
    const verification = await verifyWebsiteCrawlCandidate(candidate, role, restaurant, context);
    if (verification.isMatch && verification.confidence >= threshold) {
      await pushVerifiedMatch(candidate, verification);
    }
  }

  return verifiedMatches;
}

async function chooseVerifiedCandidate(rankedCandidates, role, restaurant, context = {}) {
  const maxAttempts = Math.min(
    Array.isArray(rankedCandidates) ? rankedCandidates.length : 0,
    Math.max(1, Number(process.env.AGENCY_WEBSITE_ASSET_AI_MAX_RETRIES || 3) + 1),
  );
  const verifiedMatches = await collectVerifiedWebsiteCrawlCandidates(
    rankedCandidates,
    role,
    restaurant,
    { maxAttempts, maxMatches: 1 },
    context,
  );
  return verifiedMatches[0] || null;
}

function summarizeVisibleText(chunks) {
  const joined = (Array.isArray(chunks) ? chunks : [])
    .map((chunk) => String(chunk || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

  if (joined.length <= BRAND_TEXT_MAX_CHARS) {
    return joined;
  }
  return `${joined.slice(0, BRAND_TEXT_MAX_CHARS)}...`;
}

async function extractBrandDataWithAi(restaurant, crawlSummary, context = {}) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured');
  }

  const textContent = summarizeVisibleText(crawlSummary.visibleTextChunks);
  const systemPrompt = `You are an expert at analyzing restaurant websites and extracting comprehensive brand information.
Analyze carefully and provide accurate, specific information based on what you find in the content.
CRITICAL: You must extract the actual restaurant/business name from the website content. Do NOT use placeholder names.
If information is not available, use null for that field. Do not make up information.`;

  const userPrompt = `Analyze this restaurant website and extract the following information in JSON format.
IMPORTANT: Extract the actual restaurant name from the website content.

{
  "businessName": "The actual name of the restaurant/business found on the website",
  "cuisineType": "The specific type of cuisine",
  "brandVoice": "The brand's tone",
  "specialties": ["list of 3-5 signature dishes or menu highlights mentioned"],
  "uniqueSellingPoints": ["2-3 things that make this restaurant special or unique"],
  "targetAudience": "description of their target customers",
  "atmosphere": "description of restaurant vibe/ambiance",
  "ownerInfo": {
    "name": "Owner's name if mentioned, or null",
    "background": "Brief background about the owner/chef if mentioned, or null"
  },
  "existingTagline": "any tagline or slogan found on the site, or null",
  "heroDescription": "A compelling 2-3 sentence description of the restaurant for the homepage",
  "aboutDescription": "A 3-4 sentence description for the About Us page highlighting what makes them special",
  "aboutPoints": ["3 key bullet points for the About page highlighting what makes them special"],
  "priceRange": "budget, moderate, or upscale based on context",
  "menuUrl": "URL to their online menu if found, or null",
  "orderingUrl": "URL to order online if found, or null"
}

Website content:
${textContent}

Respond with valid JSON only.`;

  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.APP_BASE_URL || process.env.WEB_BASE_URL || 'https://settro.net',
      'X-Title': 'Settro Website Crawl Brand Extractor',
    },
    body: JSON.stringify({
      model: BRAND_EXTRACTION_MODEL,
      temperature: 0.2,
      max_tokens: 1800,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Brand extraction failed: ${response.status} ${body}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('Brand extraction returned empty content');
  }

  const brandData = JSON.parse(content);
  logger.info('website_crawl_brand_data_extracted', {
    ...context,
    restaurant_id: restaurant.id,
    has_business_name: Boolean(brandData?.businessName),
  });
  return brandData;
}

async function clickCookieBannerDeterministically(page) {
  const selectors = [
    { selector: 'button', pattern: /accept|accept all|allow all|agree|got it|continue/i },
    { selector: '[role="button"]', pattern: /accept|accept all|allow all|agree|got it|continue/i },
    { selector: 'a', pattern: /accept|agree|continue/i },
  ];

  for (const candidate of selectors) {
    const locator = page.locator(candidate.selector).filter({ hasText: candidate.pattern }).first();
    try {
      if (!(await locator.isVisible({ timeout: 600 }))) {
        continue;
      }
      await locator.click({ timeout: 1_500 });
      return 'clicked';
    } catch {
      // continue trying deterministic candidates
    }
  }

  return 'not_found';
}

async function renderPageData(page, url) {
  const visibleText = await page.evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim());
  const backgroundData = await page.evaluate(() => {
    const out = [];
    const elements = Array.from(document.querySelectorAll('body *')).slice(0, 2000);
    for (const element of elements) {
      const style = window.getComputedStyle(element);
      const backgroundImage = style.backgroundImage || '';
      if (!backgroundImage || backgroundImage === 'none') continue;
      out.push({
        value: backgroundImage,
        className: element.className || '',
        id: element.id || '',
      });
    }
    return out;
  });

  const linkData = await page.evaluate(() => (
    Array.from(document.querySelectorAll('a[href]'))
      .map((anchor) => ({
        href: anchor.getAttribute('href') || '',
        text: (anchor.textContent || '').replace(/\s+/g, ' ').trim(),
      }))
      .filter((entry) => entry.href)
  ));

  const html = await page.content();
  const metaDescription = await page.locator('meta[name="description"]').getAttribute('content').catch(() => null);

  return {
    url,
    html,
    visibleText,
    links: linkData,
    title: await page.title(),
    metaDescription: metaDescription || null,
    backgroundData,
  };
}

function convertRenderedPageToCandidates(pageData) {
  const cssCandidates = [];
  for (const background of pageData.backgroundData || []) {
    for (const url of extractImageUrlsFromCssValue(background?.value, pageData.url)) {
      cssCandidates.push({
        url,
        source: 'css_background',
        pageUrl: pageData.url,
        alt: '',
        className: String(background?.className || ''),
        id: String(background?.id || ''),
        key: '',
        width: null,
        height: null,
      });
    }
  }

  return [
    ...extractMetaImageCandidatesFromHtml(pageData.html, pageData.url),
    ...extractLinkIconCandidatesFromHtml(pageData.html, pageData.url),
    ...extractImgCandidatesFromHtml(pageData.html, pageData.url),
    ...extractPictureImageCandidatesFromHtml(pageData.html, pageData.url),
    ...extractJsonLdImageCandidatesFromHtml(pageData.html, pageData.url),
    ...cssCandidates,
  ].map((candidate) => ({
    ...candidate,
    pageTitle: pageData.title || '',
    pageMetaDescription: pageData.metaDescription || '',
  }));
}

async function runStagehandEscalation({
  pages,
  restaurant,
  context,
  jobTimeoutMs = 90_000,
  triggerReason = 'candidate_gap',
}) {
  const model = String(process.env.STAGEHAND_MODEL || 'openai/gpt-4.1-mini').trim();
  const hasProviderKey = Boolean(
    process.env.OPENAI_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    process.env.GOOGLE_API_KEY,
  );

  if (!hasProviderKey || pages.length === 0) {
    return {
      invoked: false,
      reason: hasProviderKey ? 'no_pages_selected' : 'missing_stagehand_provider_key',
      pages: [],
      actionsExecuted: [],
      candidates: [],
      calls: 0,
    };
  }

  const { StagehandCrawler } = await import('@crawlee/stagehand');
  const escalatedCandidates = [];
  const actionsExecuted = [];
  let calls = 0;
  const stagehandTimeoutMs = Math.max(1, Math.min(Number(jobTimeoutMs) || 90_000, 90_000));

  const crawler = new StagehandCrawler({
    maxRequestsPerCrawl: pages.length,
    maxConcurrency: 1,
    stagehandOptions: {
      env: String(process.env.STAGEHAND_ENV || 'LOCAL'),
      model,
      verbose: 0,
      domSettleTimeout: 30_000,
    },
    async requestHandler({ page, request }) {
      const actionsForPage = [];
      const pageDeadline = Date.now() + 30_000;
      const executeAction = async (label, fn) => {
        if (Date.now() >= pageDeadline) {
          throw new CrawlTimeoutError('Stagehand page escalation timed out');
        }
        calls += 1;
        await fn();
        actionsForPage.push(label);
      };

      try {
        await executeAction('accept_cookie_banner', () => page.act('Accept the cookie consent banner if it is visible'));
      } catch {
        // no-op
      }

      try {
        await executeAction('scroll_once', () => page.act('Scroll down once to reveal lazily loaded content'));
      } catch {
        // no-op
      }

      try {
        const observed = await page.observe();
        const allowedAction = (Array.isArray(observed) ? observed : []).find((candidate) => {
          const label = `${candidate?.element || ''} ${candidate?.description || ''}`.toLowerCase();
          return ['load more', 'next', 'gallery', 'menu'].some((token) => label.includes(token));
        });
        if (allowedAction?.element) {
          await executeAction(`click:${allowedAction.element}`, () => page.act(`Click the ${allowedAction.element}`));
        }
      } catch {
        // no-op
      }

      const pageData = await renderPageData(page, request.loadedUrl || request.url);
      escalatedCandidates.push(...convertRenderedPageToCandidates(pageData));
      actionsExecuted.push({
        url: request.loadedUrl || request.url,
        actions: actionsForPage,
      });
    },
  });

  const crawlPromise = crawler.run(
    pages.map((pageUrl) => ({
      url: pageUrl,
      uniqueKey: `stagehand:${pageUrl}`,
    })),
  );

  let stagehandTimeout = null;
  try {
    await Promise.race([
      crawlPromise,
      new Promise((_, reject) => {
        stagehandTimeout = setTimeout(() => {
          crawler.stop('stagehand_deadline_exceeded');
          reject(new CrawlTimeoutError('Stagehand job escalation timed out'));
        }, stagehandTimeoutMs);
      }),
    ]);
  } finally {
    if (stagehandTimeout) {
      clearTimeout(stagehandTimeout);
    }
  }

  logger.info('website_crawl_stagehand_completed', {
    ...context,
    pages: pages.length,
    calls,
  });

  return {
    invoked: true,
    reason: triggerReason,
    pages,
    actionsExecuted,
    candidates: escalatedCandidates,
    calls,
  };
}

async function runPlaywrightDiscoveryAndRender({
  job,
  restaurant,
  diagnostics,
  rootPage,
  limits,
  deadlineMs,
}) {
  const { PlaywrightCrawler } = await import('crawlee');

  const rootUrl = rootPage.safeUrl;
  const requestQueueName = buildWebsiteCrawlRequestQueueName(job.id);
  const requestQueue = await createFreshWebsiteCrawlRequestQueue(job.id);
  const discoveredUrls = new Set([normalizeHtmlPageUrl(rootUrl, job.website_url)]);
  const crawlSummary = {
    visibleTextChunks: [],
    links: [],
    pageResults: [],
    imageCandidates: [],
    skippedUrls: [],
    blockedByRobotsCount: 0,
  };

  let robots = null;
  const sitemapUrls = [];
  try {
    const robotsUrl = new URL('/robots.txt', rootUrl).toString();
    const robotsFetch = await fetchTextResponse(robotsUrl, {
      timeoutMs: 8_000,
      maxBytes: 256 * 1024,
      accept: 'text/plain,*/*;q=0.8',
    });
    robots = extractRobotsDirectives(robotsFetch.text, robotsUrl);
    sitemapUrls.push(...robots.sitemapUrls);
    diagnostics.discovery = mergeObject(diagnostics.discovery, {
      robots_fetched: true,
      sitemap_present: robots.sitemapUrls.length > 0,
      sitemap_url_count: robots.sitemapUrls.length,
    });
  } catch {
    diagnostics.discovery = mergeObject(diagnostics.discovery, {
      robots_fetched: false,
      sitemap_present: false,
      sitemap_url_count: 0,
    });
  }

  const pendingSitemaps = [...sitemapUrls];
  const fetchedSitemaps = new Set();
  while (pendingSitemaps.length > 0 && fetchedSitemaps.size < MAX_SITEMAP_FETCHES) {
    const sitemapUrl = pendingSitemaps.shift();
    if (!sitemapUrl || fetchedSitemaps.has(sitemapUrl)) continue;
    fetchedSitemaps.add(sitemapUrl);
    try {
      const sitemapFetch = await fetchTextResponse(sitemapUrl, {
        timeoutMs: 10_000,
        maxBytes: SITEMAP_RESPONSE_MAX_BYTES,
        accept: 'application/xml,text/xml;q=0.9,*/*;q=0.8',
      });
      const parsed = parseSitemapXml(sitemapFetch.text, sitemapUrl);
      for (const nestedSitemapUrl of parsed.sitemapUrls) {
        if (!fetchedSitemaps.has(nestedSitemapUrl)) {
          pendingSitemaps.push(nestedSitemapUrl);
        }
      }
      const filteredUrls = filterDiscoveredHtmlPageUrls(parsed.urls, {
        rootUrl,
        exactSubmittedRootUrl: job.website_url,
        maxCount: limits.maxPages,
      });
      for (const candidateUrl of filteredUrls) {
        if (robots && !robots.isAllowed(candidateUrl, { submittedRootUrl: job.website_url })) {
          crawlSummary.blockedByRobotsCount += 1;
          continue;
        }
        discoveredUrls.add(candidateUrl);
      }
    } catch (error) {
      logger.warn('website_crawl_sitemap_fetch_failed', {
        ...buildJobLogMeta(job),
        sitemap_url: sitemapUrl,
        error: error?.message || 'sitemap_fetch_failed',
      });
    }
  }

  const rootLinks = classifyLinkCollections(rootPage.links, rootUrl);
  for (const candidateUrl of filterDiscoveredHtmlPageUrls(rootPage.links.map((entry) => entry.href), {
    rootUrl,
    exactSubmittedRootUrl: job.website_url,
    maxCount: limits.maxPages,
  })) {
    if (robots && !robots.isAllowed(candidateUrl, { submittedRootUrl: job.website_url })) {
      crawlSummary.blockedByRobotsCount += 1;
      continue;
    }
    discoveredUrls.add(candidateUrl);
  }

  diagnostics.discovery = mergeObject(diagnostics.discovery, {
    page_queue_count: Math.min(discoveredUrls.size, limits.maxPages),
    blocked_by_robots_count: crawlSummary.blockedByRobotsCount,
    request_queue_name: requestQueueName,
  });
  diagnostics.progress = mergeObject(diagnostics.progress, {
    phase: 'render',
    page_queue_count: Math.min(discoveredUrls.size, limits.maxPages),
    updated_at: nowIso(),
  });
  await flushJobRecord(job.id, diagnostics);

  const crawler = new PlaywrightCrawler({
    requestQueue,
    maxRequestsPerCrawl: limits.maxPages,
    maxConcurrency: limits.maxConcurrency,
    navigationTimeoutSecs: 30,
    requestHandlerTimeoutSecs: 60,
    headless: true,
    async requestHandler({ page, request, crawler: activeCrawler }) {
      if (Date.now() >= deadlineMs) {
        activeCrawler.stop('crawl_deadline_exceeded');
        throw new CrawlTimeoutError();
      }

      const pageStart = Date.now();
      const loadedUrl = request.loadedUrl || request.url;
      const cookieBannerResult = await clickCookieBannerDeterministically(page);
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(750);
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
      await page.waitForTimeout(1_000);

      const pageData = await renderPageData(page, loadedUrl);
      const pageCandidates = convertRenderedPageToCandidates(pageData);
      crawlSummary.pageResults.push(pageData);
      crawlSummary.visibleTextChunks.push(pageData.title || '', pageData.metaDescription || '', pageData.visibleText || '');
      crawlSummary.links.push(...pageData.links);
      crawlSummary.imageCandidates.push(...pageCandidates);

      const renderFacts = {
        url: loadedUrl,
        load_time_ms: Date.now() - pageStart,
        cookie_banner_click_result: cookieBannerResult,
        scroll_applied: true,
        dom_image_count: extractImgCandidatesFromHtml(pageData.html, loadedUrl).length,
        css_background_count: pageData.backgroundData.length,
        json_ld_image_count: extractJsonLdImageCandidatesFromHtml(pageData.html, loadedUrl).length,
      };

      diagnostics.render.pages.push(renderFacts);
      diagnostics.discovery.pages_crawled = crawlSummary.pageResults.length;
      diagnostics.progress = mergeObject(diagnostics.progress, {
        phase: 'render',
        pages_crawled: crawlSummary.pageResults.length,
        updated_at: nowIso(),
      });
      await flushJobRecord(job.id, diagnostics);

      const depth = Number(request.userData?.depth || 0);
      if (depth >= limits.maxDiscoveryDepth) {
        return;
      }

      const nextUrls = filterDiscoveredHtmlPageUrls(pageData.links.map((entry) => entry.href), {
        rootUrl,
        exactSubmittedRootUrl: job.website_url,
        maxCount: limits.maxPages,
      });

      const toAdd = [];
      for (const candidateUrl of nextUrls) {
        if (discoveredUrls.has(candidateUrl)) continue;
        if (robots && !robots.isAllowed(candidateUrl, { submittedRootUrl: job.website_url })) {
          crawlSummary.blockedByRobotsCount += 1;
          crawlSummary.skippedUrls.push(candidateUrl);
          continue;
        }
        discoveredUrls.add(candidateUrl);
        toAdd.push({
          url: candidateUrl,
          uniqueKey: candidateUrl,
          userData: { depth: depth + 1 },
        });
      }

      if (toAdd.length > 0) {
        await activeCrawler.addRequests(toAdd, { forefront: false });
      }
    },
  });

  const initialRequests = Array.from(discoveredUrls)
    .slice(0, limits.maxPages)
    .map((pageUrl) => ({
      url: pageUrl,
      uniqueKey: pageUrl,
      userData: { depth: 0 },
    }));

  try {
    await crawler.run(initialRequests, { purgeRequestQueue: false });
  } finally {
    try {
      await dropWebsiteCrawlRequestQueue(requestQueue);
    } catch (error) {
      logger.warn('website_crawl_request_queue_cleanup_failed', {
        ...buildJobLogMeta(job),
        request_queue_name: requestQueueName,
        error: error?.message || 'request_queue_cleanup_failed',
      });
    }
  }

  diagnostics.discovery = mergeObject(diagnostics.discovery, {
    blocked_by_robots_count: crawlSummary.blockedByRobotsCount,
    skipped_urls: crawlSummary.skippedUrls.slice(0, 100),
    page_queue_count: initialRequests.length,
    pages_crawled: crawlSummary.pageResults.length,
    root_menu_links: rootLinks.menuLinks,
    root_order_links: rootLinks.orderLinks,
    root_gallery_links: rootLinks.galleryLinks,
    root_about_links: rootLinks.aboutLinks,
  });

  return crawlSummary;
}

async function performWebsiteCrawl(job) {
  const diagnostics = createJobDiagnostics(job);
  try {
    diagnostics.progress = mergeObject(diagnostics.progress, {
      phase: 'preflight',
      updated_at: nowIso(),
    });
    await flushJobRecord(job.id, diagnostics);

    const restaurantResult = await query(
      `SELECT id, name, dba_name, legal_business_name, existing_website_url, scraped_brand_data
       FROM restaurants
       WHERE id = $1
       LIMIT 1`,
      [job.restaurant_id],
    );

    const restaurant = restaurantResult.rows[0];
    if (!restaurant) {
      throw new Error('Restaurant not found');
    }

    const normalizedInputUrl = normalizeWebsiteUrlInput(job.website_url);
    const correlationMeta = buildJobLogMeta(job);
    const deadlineMs = Date.now() + buildPurposeConfig(job.purpose).maxDurationMs;
    const preflightFetch = await fetchTextResponse(normalizedInputUrl, {
      timeoutMs: 15_000,
      maxBytes: ROOT_RESPONSE_MAX_BYTES,
    });

    const safeUrl = normalizeRootUrl(preflightFetch.response.url || normalizedInputUrl);
    const contentType = String(preflightFetch.response.headers.get('content-type') || '');
    if (!isHtmlLikeContentType(contentType)) {
      const error = new Error('Website URL did not return HTML content');
      error.code = 'non_html_root_response';
      throw error;
    }

    diagnostics.preflight = {
      requested_url: normalizedInputUrl,
      normalized_root_url: safeUrl,
      content_type: contentType,
      content_length: Number.parseInt(String(preflightFetch.response.headers.get('content-length') || ''), 10) || null,
    };
    diagnostics.progress = mergeObject(diagnostics.progress, {
      phase: 'discovery',
      updated_at: nowIso(),
    });
    await flushJobRecord(job.id, diagnostics);

    logger.info('website_crawl_preflight_completed', {
      ...correlationMeta,
      normalized_root_url: safeUrl,
      content_type: contentType || null,
    });

    const rootPage = {
      safeUrl,
      links: Array.from(preflightFetch.text.matchAll(/<a\b[^>]*href=(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/gi)).map((match) => ({
        href: match[1] || match[2] || match[3] || '',
        text: '',
      })),
    };

    const crawlSummary = await runPlaywrightDiscoveryAndRender({
      job,
      restaurant,
      diagnostics,
      rootPage,
      limits: buildPurposeConfig(job.purpose),
      deadlineMs,
    });

    if (Date.now() >= deadlineMs) {
      throw new CrawlTimeoutError();
    }

    diagnostics.progress = mergeObject(diagnostics.progress, {
      phase: 'rank',
      updated_at: nowIso(),
    });
    await flushJobRecord(job.id, diagnostics);

    const deterministicRanking = rankAssetCandidates(crawlSummary.imageCandidates);
    const activationCandidates = buildActivationImageCandidates(crawlSummary.imageCandidates);
    activationCandidates.image_scan_summary.crawled_page_count = crawlSummary.pageResults.length;

    const linkCollections = classifyLinkCollections(crawlSummary.links, safeUrl);
    const verifiedLogo = await chooseVerifiedCandidate(deterministicRanking.rankedLogos, 'logo', restaurant, correlationMeta);
    const verifiedHero = await chooseVerifiedCandidate(deterministicRanking.rankedFood, 'food_hero', restaurant, correlationMeta);
    const stagehandTriggerReasons = [];
    if (!verifiedLogo) {
      stagehandTriggerReasons.push(
        deterministicRanking.rankedLogos.length === 0 ? 'missing_logo' : 'subthreshold_logo',
      );
    }
    if (activationCandidates.food_image_candidates.length === 0) {
      stagehandTriggerReasons.push('missing_food');
    } else if (!verifiedHero) {
      stagehandTriggerReasons.push('subthreshold_food');
    }
    const needsStagehand = stagehandTriggerReasons.length > 0;

    let allCandidates = [...crawlSummary.imageCandidates];
    let stagehandResult = {
      invoked: false,
      reason: null,
      pages: [],
      actionsExecuted: [],
      candidates: [],
      calls: 0,
    };

    if (needsStagehand) {
      const stagehandPages = [...new Set([
        safeUrl,
        linkCollections.galleryLinks[0] || null,
        linkCollections.aboutLinks[0] || null,
      ].filter(Boolean))].slice(0, 3);

      const stagehandTriggerReason = stagehandTriggerReasons.join(',') || 'candidate_gap';

      diagnostics.stagehand = mergeObject(diagnostics.stagehand, {
        invoked: stagehandPages.length > 0,
        trigger_reason: stagehandTriggerReason,
        trigger_reasons: stagehandTriggerReasons,
        pages: stagehandPages,
      });
      diagnostics.progress = mergeObject(diagnostics.progress, {
        phase: 'stagehand',
        stagehand_invoked: stagehandPages.length > 0,
        updated_at: nowIso(),
      });
      await flushJobRecord(job.id, diagnostics);

      stagehandResult = await runStagehandEscalation({
        pages: stagehandPages,
        restaurant,
        context: correlationMeta,
        jobTimeoutMs: Math.max(1, Math.min(90_000, deadlineMs - Date.now())),
        triggerReason: stagehandTriggerReason,
      });
      allCandidates = [...allCandidates, ...stagehandResult.candidates];
    }

    const finalRanking = rankAssetCandidates(allCandidates);
    const finalVerifiedLogo = verifiedLogo || await chooseVerifiedCandidate(finalRanking.rankedLogos, 'logo', restaurant, correlationMeta);
    const finalVerifiedHero = verifiedHero || await chooseVerifiedCandidate(finalRanking.rankedFood, 'food_hero', restaurant, correlationMeta);
    const existingBrandData = safeJsonObject(restaurant.scraped_brand_data);
    const {
      interior_image_candidates: _legacyInteriorImageCandidates,
      default_interior_image_url: _legacyDefaultInteriorImageUrl,
      selected_interior_image_url: _legacySelectedInteriorImageUrl,
      interior_selection_mode: _legacyInteriorSelectionMode,
      ...existingActivation
    } = safeJsonObject(existingBrandData.activation);
    const crawlMeta = buildWebsiteCrawlMeta(job, crawlSummary, safeUrl, stagehandResult);
    const partialLogoUrl =
      finalVerifiedLogo?.url ||
      finalRanking.topLogo?.url ||
      String(existingBrandData.logoUrl || '').trim() ||
      null;
    let lastPersistedPartialFoodCount = 0;
    const persistPartialActivationSnapshot = async (verifiedFoodMatches) => {
      if (!Array.isArray(verifiedFoodMatches)) {
        return;
      }

      const verifiedFoodCount = verifiedFoodMatches.length;
      if (verifiedFoodCount < ONBOARDING_EARLY_UNLOCK_FOOD_CANDIDATE_COUNT) {
        return;
      }
      if (verifiedFoodCount === lastPersistedPartialFoodCount) {
        return;
      }

      lastPersistedPartialFoodCount = verifiedFoodCount;
      const heroImages = verifiedFoodMatches
        .slice(0, 5)
        .map((candidate) => candidate.url);
      const crawlOwnedActivation = applyVerifiedFoodSelection(
        buildActivationImageCandidates(allCandidates),
        verifiedFoodMatches.map((candidate) => candidate.url),
      );
      crawlOwnedActivation.image_scan_summary.crawled_page_count = crawlSummary.pageResults.length;

      const activation = {
        ...existingActivation,
        ...crawlOwnedActivation,
        image_scan_summary: mergeObject(
          safeJsonObject(existingActivation.image_scan_summary),
          crawlOwnedActivation.image_scan_summary,
        ),
      };

      const partialBrandData = {
        ...existingBrandData,
        activation,
        heroImages,
        logoUrl: partialLogoUrl,
        sourceUrl: safeUrl,
        scrapedAt: nowIso(),
        crawl_meta: mergeObject(
          safeJsonObject(existingBrandData.crawl_meta),
          crawlMeta,
        ),
      };
      const partialResultJson = buildWebsiteCrawlResultJson({
        job,
        status: 'running',
        brandData: partialBrandData,
        websiteUrl: safeUrl,
        activation,
        logoUrl: partialLogoUrl,
        heroImages,
        brandLogoStatus: 'processing',
      });

      await persistWebsiteCrawlActivationSnapshot({
        job,
        restaurant,
        websiteUrl: safeUrl,
        scrapedBrandData: partialBrandData,
        diagnostics,
        resultJson: partialResultJson,
      });
    };
    const assetAi = getWebsiteCrawlAssetAiConfig();
    const finalVerifiedFoodCandidates = await collectVerifiedWebsiteCrawlCandidates(
      finalRanking.rankedFood,
      'food_hero',
      restaurant,
      {
        maxAttempts: assetAi.galleryMaxAttempts,
        maxMatches: assetAi.galleryMaxMatches,
        prefilledMatches: finalVerifiedHero ? [finalVerifiedHero] : [],
        minimumFoodCandidateCount: ONBOARDING_EARLY_UNLOCK_FOOD_CANDIDATE_COUNT,
        onVerifiedMatchesChanged: persistPartialActivationSnapshot,
      },
      correlationMeta,
    );
    const chosenHeroCandidate = finalVerifiedHero || finalVerifiedFoodCandidates[0] || null;
    const crawlOwnedActivation = applyVerifiedFoodSelection(
      buildActivationImageCandidates(allCandidates),
      finalVerifiedFoodCandidates.map((candidate) => candidate.url),
    );
    crawlOwnedActivation.image_scan_summary.crawled_page_count = crawlSummary.pageResults.length;

    const finalActivation = {
      ...existingActivation,
      ...crawlOwnedActivation,
      image_scan_summary: mergeObject(
        safeJsonObject(existingActivation.image_scan_summary),
        crawlOwnedActivation.image_scan_summary,
      ),
    };

    const logoResolution = await runBrandLogoPipeline({
      restaurantId: restaurant.id,
      websiteUrl: safeUrl,
      logoUrl: finalVerifiedLogo?.url || finalRanking.topLogo?.url || null,
      correlationId: job.correlation_id || randomUUID(),
    });

    const brandData = await extractBrandDataWithAi(restaurant, crawlSummary, correlationMeta);
    const heroImages = finalVerifiedFoodCandidates.slice(0, 5).map((candidate) => candidate.url);

    const fullBrandData = {
      ...brandData,
      logoUrl: logoResolution.brandLogoSourceUrl || finalVerifiedLogo?.url || finalRanking.topLogo?.url || null,
      logoValidated: Boolean(finalVerifiedLogo),
      brandLogoPath: logoResolution.brandLogoPath,
      brandLogoStatus: logoResolution.status,
      heroImages,
      activation: finalActivation,
      socialMediaLinks: linkCollections.socialLinks,
      scrapedAt: nowIso(),
      sourceUrl: safeUrl,
      crawl_meta: crawlMeta,
    };

    diagnostics.ranking = {
      total_candidates: allCandidates.length,
      logo_candidate_total: finalRanking.rankedLogos.length,
      food_candidate_total: finalRanking.rankedFood.length,
      chosen_logo_url: fullBrandData.logoUrl,
      chosen_hero_url: chosenHeroCandidate?.url || null,
      logo_verification_score: finalVerifiedLogo?.verification?.confidence || null,
      hero_verification_score: chosenHeroCandidate?.verification?.confidence || null,
      rejection_reasons: {
        logo: finalVerifiedLogo ? [] : ['no_verified_logo'],
        food_hero: chosenHeroCandidate ? [] : ['no_verified_food_hero'],
      },
    };
    diagnostics.stagehand = mergeObject(diagnostics.stagehand, {
      invoked: stagehandResult.invoked,
      reason: stagehandResult.reason,
      pages: stagehandResult.pages,
      actions_executed: stagehandResult.actionsExecuted,
      calls: stagehandResult.calls,
    });
    diagnostics.output = {
      food_candidate_count: finalActivation.food_image_candidates.length,
      fallback_candidate_count: finalActivation.fallback_image_candidates.length,
      heroImages_count: heroImages.length,
      logoValidated: Boolean(finalVerifiedLogo),
      reused_cached_result: false,
    };

    const resultJson = buildWebsiteCrawlResultJson({
      job,
      status: 'succeeded',
      brandData: fullBrandData,
      websiteUrl: safeUrl,
      activation: finalActivation,
      logoUrl: fullBrandData.logoUrl,
      heroImages,
      brandLogoStatus: logoResolution.status,
      brandLogoUrl: logoResolution.brandLogoUrl,
      brandLogoPath: logoResolution.brandLogoPath,
      brandLogoSourceUrl: logoResolution.brandLogoSourceUrl,
      brandLogoError: logoResolution.brandLogoError,
    });

    diagnostics.progress = mergeObject(diagnostics.progress, {
      phase: 'persist',
      updated_at: nowIso(),
    });
    await persistWebsiteCrawlActivationSnapshot({
      job,
      restaurant,
      websiteUrl: safeUrl,
      scrapedBrandData: fullBrandData,
      businessName: brandData?.businessName,
      diagnostics,
      resultJson,
    });

    logger.info('website_crawl_completed', {
      ...correlationMeta,
      pages_crawled: crawlSummary.pageResults.length,
      food_candidate_count: finalActivation.food_image_candidates.length,
      fallback_candidate_count: finalActivation.fallback_image_candidates.length,
      logo_validated: Boolean(finalVerifiedLogo),
      stagehand_invoked: stagehandResult.invoked,
    });

    return { resultJson, diagnostics };
  } catch (error) {
    error.diagnostics = diagnostics;
    throw error;
  }
}

async function markJobRetried(job, error, diagnostics) {
  await flushJobRecord(job.id, diagnostics, {
    status: 'queued',
    errorCode: String(error?.code || 'crawl_failed'),
    errorMessage: String(error?.message || 'Website crawl failed').slice(0, 4000),
  });
}

async function markJobFinished(job, status, error, diagnostics, resultJson = null) {
  await flushJobRecord(job.id, diagnostics, {
    status,
    errorCode: error ? String(error?.code || status) : null,
    errorMessage: error ? String(error?.message || 'Website crawl failed').slice(0, 4000) : null,
    resultJson,
    finishedAt: nowIso(),
  });
}

export async function claimWebsiteCrawlJobs(limit = 1) {
  const normalizedLimit = Math.max(1, Math.min(10, Number(limit) || 1));
  return withTransaction(async (client) => {
    const result = await client.query(
      `WITH picked AS (
         SELECT id
         FROM website_crawl_jobs
         WHERE status = 'queued'
            OR (
              status = 'running'
              AND claimed_at <= NOW() - (($2::text || ' seconds')::interval)
            )
         ORDER BY created_at
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       UPDATE website_crawl_jobs w
       SET status = 'running',
           attempt_count = w.attempt_count + 1,
           claimed_at = NOW(),
           started_at = COALESCE(w.started_at, NOW()),
           error_code = NULL,
           error_message = NULL,
           updated_at = NOW()
       FROM picked
       WHERE w.id = picked.id
       RETURNING w.*`,
      [normalizedLimit, String(STALE_RUNNING_SECONDS)],
    );
    return result.rows;
  });
}

export async function processWebsiteCrawlBatch(limit = 1, context = {}) {
  const jobs = await claimWebsiteCrawlJobs(limit);
  const results = [];

  for (const job of jobs) {
    const diagnostics = createJobDiagnostics(job);
    logger.info('website_crawl_job_started', {
      ...buildJobLogMeta(job, context),
      attempt_count: job.attempt_count,
    });

    try {
      const { resultJson, diagnostics: finalDiagnostics } = await performWebsiteCrawl(job);
      await markJobFinished(job, 'succeeded', null, finalDiagnostics, resultJson);
      results.push({ id: job.id, ok: true, status: 'succeeded' });
    } catch (error) {
      const latestDiagnostics = error?.diagnostics || createJobDiagnostics(job);
      latestDiagnostics.progress = mergeObject(latestDiagnostics.progress, {
        phase: error instanceof CrawlTimeoutError ? 'timed_out' : 'failed',
        updated_at: nowIso(),
      });

      if (error instanceof CrawlTimeoutError) {
        await markJobFinished(job, 'timed_out', error, latestDiagnostics, null);
        logger.error('website_crawl_job_timed_out', {
          ...buildJobLogMeta(job, context),
          attempt_count: job.attempt_count,
          error: error?.message || 'Website crawl timed out',
          progress_phase: latestDiagnostics?.progress?.phase || null,
          pages_crawled: latestDiagnostics?.discovery?.pages_crawled || 0,
          page_queue_count: latestDiagnostics?.progress?.page_queue_count || 0,
          stagehand_invoked: Boolean(latestDiagnostics?.stagehand?.invoked),
        });
        results.push({ id: job.id, ok: false, status: 'timed_out', error: error.message });
        continue;
      }

      const currentAttemptCount = Number(job.attempt_count || 0);
      if (currentAttemptCount < MAX_ATTEMPTS) {
        await markJobRetried(job, error, latestDiagnostics);
        logger.warn('website_crawl_job_requeued', {
          ...buildJobLogMeta(job, context),
          attempt_count: currentAttemptCount,
          next_attempt_count: currentAttemptCount + 1,
          error: error?.message || 'website_crawl_failed',
          progress_phase: latestDiagnostics?.progress?.phase || null,
        });
        results.push({ id: job.id, ok: false, status: 'queued', error: error.message });
      } else {
        await markJobFinished(job, 'failed', error, latestDiagnostics, null);
        logger.error('website_crawl_job_failed_terminal', {
          ...buildJobLogMeta(job, context),
          attempt_count: currentAttemptCount,
          error: error?.message || 'website_crawl_failed',
          progress_phase: latestDiagnostics?.progress?.phase || null,
          pages_crawled: latestDiagnostics?.discovery?.pages_crawled || 0,
          page_queue_count: latestDiagnostics?.progress?.page_queue_count || 0,
          stagehand_invoked: Boolean(latestDiagnostics?.stagehand?.invoked),
        });
        results.push({ id: job.id, ok: false, status: 'failed', error: error.message });
      }

      logger.error('website_crawl_job_failed', {
        ...buildJobLogMeta(job, context),
        error: error?.message || 'website_crawl_failed',
      });
    }
  }

  return results;
}

export async function getWebsiteCrawlHealthSnapshot() {
  const result = await query(
    `SELECT status, COUNT(*)::int AS count
     FROM website_crawl_jobs
     GROUP BY status`,
    [],
  );

  const counts = {
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    timed_out: 0,
  };

  for (const row of result.rows) {
    counts[String(row.status || '')] = Number(row.count || 0);
  }

  return counts;
}

export async function getLatestSuccessfulCrawlResult(restaurantId, purpose = null) {
  const values = [restaurantId];
  const filters = ['restaurant_id = $1', "status = 'succeeded'"];
  if (purpose) {
    values.push(purpose);
    filters.push(`purpose = $${values.length}`);
  }

  const result = await query(
    `SELECT *
     FROM website_crawl_jobs
     WHERE ${filters.join(' AND ')}
     ORDER BY created_at DESC
     LIMIT 1`,
    values,
  );

  return result.rows[0] || null;
}

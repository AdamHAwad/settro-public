import { XMLParser } from 'fast-xml-parser';
import robotsParser from 'robots-parser';
import { getDomain } from 'tldts';

const NON_HTML_PAGE_EXTENSION_PATTERN =
  /\.(?:avif|bmp|css|csv|docx?|gif|ico|jpe?g|json|js|map|m4a|mov|mp3|mp4|pdf|png|svg|txt|wav|webm|webp|woff2?|xml|zip)$/i;

const LOW_VALUE_IMAGE_TOKENS = [
  'placeholder',
  'spacer',
  'blank',
  'dummy',
  'transparent',
  'pixel',
  'tracker',
  'tracking',
];

const IMAGE_RENDITION_QUERY_PARAMS = new Set([
  'auto',
  'dpr',
  'fit',
  'format',
  'h',
  'height',
  'q',
  'quality',
  'w',
  'width',
]);

const MENU_LINK_TOKENS = ['menu', 'food', 'dinner', 'lunch', 'brunch', 'eat'];
const ORDER_LINK_TOKENS = ['order', 'delivery', 'pickup', 'carryout', 'takeout'];
const GALLERY_LINK_TOKENS = ['gallery', 'photos', 'image', 'dish', 'food'];
const ABOUT_LINK_TOKENS = ['about', 'our story', 'visit', 'inside', 'interior', 'location', 'dining', 'space'];
const FOOD_CANDIDATE_TOKENS = [
  'food',
  'dish',
  'meal',
  'plate',
  'menu',
  'pizza',
  'burger',
  'taco',
  'sushi',
  'cocktail',
  'dessert',
];
const INTERIOR_POSITIVE_TOKENS = [
  'interior',
  'inside',
  'dining',
  'dining room',
  'seating',
  'table',
  'booth',
  'chair',
  'counter',
  'display case',
  'bakery',
  'bar',
  'cafe',
  'restaurant',
  'lounge',
  'room',
];
const INTERIOR_NEGATIVE_TOKENS = [
  'food',
  'dish',
  'plate',
  'meal',
  'menu',
  'logo',
  'icon',
  'favicon',
  'brandmark',
  'wordmark',
  'storefront',
  'outside',
  'outdoor',
  'exterior',
  'patio',
  'terrace',
  'kitchen',
  'restroom',
  'bathroom',
  'washroom',
  'parking',
];

const SOCIAL_HOSTS = new Set([
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'yelp.com',
  'tiktok.com',
]);

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  trimValues: true,
  parseTagValue: false,
});

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

function normalizeWhitespace(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function buildCandidateHaystack(candidate = {}) {
  return [
    candidate.url,
    candidate.alt,
    candidate.className,
    candidate.id,
    candidate.key,
    candidate.source,
    candidate.pageUrl,
    candidate.pageTitle,
    candidate.pageMetaDescription,
  ]
    .map((value) => String(value || '').toLowerCase())
    .join(' ');
}

function parseTagAttributes(tag) {
  const attrs = {};
  const attrRegex = /([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = String(match[1] || '').toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? '';
    if (!key) continue;
    attrs[key] = String(value || '').trim();
  }
  return attrs;
}

function normalizeUrlCandidate(raw, baseUrl = null) {
  const value = String(raw || '').trim();
  if (!value || value.startsWith('data:') || value.startsWith('javascript:')) {
    return null;
  }

  try {
    const normalized = baseUrl ? new URL(value, baseUrl) : new URL(value);
    if (!['http:', 'https:'].includes(normalized.protocol)) {
      return null;
    }
    return normalized.toString();
  } catch {
    return null;
  }
}

function inferDimensionsFromUrl(url) {
  const value = String(url || '');
  if (!value) return { width: null, height: null };

  const wixLike = value.match(/[\/,_-]w[_-](\d+)[,/_-]h[_-](\d+)/i);
  if (wixLike) {
    return {
      width: Number.parseInt(wixLike[1], 10) || null,
      height: Number.parseInt(wixLike[2], 10) || null,
    };
  }

  try {
    const parsed = new URL(value);
    const formatWidth = String(parsed.searchParams.get('format') || '').match(/^(\d+)w$/i);
    const width = Number.parseInt(parsed.searchParams.get('w') || parsed.searchParams.get('width') || '', 10);
    const height = Number.parseInt(parsed.searchParams.get('h') || parsed.searchParams.get('height') || '', 10);
    return {
      width: Number.isFinite(width) ? width : (formatWidth ? Number.parseInt(formatWidth[1], 10) || null : null),
      height: Number.isFinite(height) ? height : null,
    };
  } catch {
    return { width: null, height: null };
  }
}

export function canonicalizeImageCandidateUrl(rawUrl) {
  const normalized = normalizeUrlCandidate(rawUrl);
  if (!normalized) return null;

  try {
    const parsed = new URL(normalized);
    parsed.hash = '';

    for (const key of [...parsed.searchParams.keys()]) {
      if (IMAGE_RENDITION_QUERY_PARAMS.has(String(key || '').toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }

    return parsed.toString();
  } catch {
    return normalized;
  }
}

function candidateResolutionScore(candidate = {}) {
  const width = Number(candidate.width || 0);
  const height = Number(candidate.height || 0);
  if (width > 0 && height > 0) return width * height;
  if (width > 0) return width;
  if (height > 0) return height;
  return 0;
}

function chooseBetterDuplicateCandidate(existing, incoming) {
  const existingResolution = candidateResolutionScore(existing);
  const incomingResolution = candidateResolutionScore(incoming);

  if (incomingResolution !== existingResolution) {
    return incomingResolution > existingResolution ? incoming : existing;
  }

  const existingSourceLength = buildCandidateHaystack(existing).length;
  const incomingSourceLength = buildCandidateHaystack(incoming).length;
  if (incomingSourceLength !== existingSourceLength) {
    return incomingSourceLength > existingSourceLength ? incoming : existing;
  }

  const existingUrlLength = String(existing?.url || '').length;
  const incomingUrlLength = String(incoming?.url || '').length;
  return incomingUrlLength >= existingUrlLength ? incoming : existing;
}

export function extractMetaImageCandidatesFromHtml(html, baseUrl) {
  const out = [];
  const metaRegex = /<meta\b[^>]*>/gi;
  let match;
  while ((match = metaRegex.exec(String(html || ''))) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const key = String(attrs.property || attrs.name || '').toLowerCase();
    if (!['og:image', 'twitter:image', 'twitter:image:src'].includes(key)) continue;
    const resolved = normalizeUrlCandidate(attrs.content || '', baseUrl);
    if (!resolved) continue;
    const inferred = inferDimensionsFromUrl(resolved);
    out.push({
      url: resolved,
      source: 'meta',
      pageUrl: baseUrl,
      alt: '',
      className: '',
      id: '',
      key,
      width: inferred.width,
      height: inferred.height,
    });
  }
  return out;
}

export function extractLinkIconCandidatesFromHtml(html, baseUrl) {
  const out = [];
  const linkRegex = /<link\b[^>]*>/gi;
  let match;
  while ((match = linkRegex.exec(String(html || ''))) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const rel = String(attrs.rel || '').toLowerCase();
    if (!rel) continue;
    if (!rel.includes('icon') && !rel.includes('mask-icon') && !rel.includes('apple-touch-icon')) continue;
    const resolved = normalizeUrlCandidate(attrs.href || '', baseUrl);
    if (!resolved) continue;
    const inferred = inferDimensionsFromUrl(resolved);
    out.push({
      url: resolved,
      source: 'link_icon',
      pageUrl: baseUrl,
      alt: '',
      className: '',
      id: '',
      key: rel,
      width: inferred.width,
      height: inferred.height,
    });
  }
  return out;
}

export function extractImgCandidatesFromHtml(html, baseUrl) {
  const out = [];
  const imgRegex = /<img\b[^>]*>/gi;
  const sourcePriority = ['data-src', 'data-lazy-src', 'data-original', 'data-image', 'src'];
  let match;
  while ((match = imgRegex.exec(String(html || ''))) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const rawValue = sourcePriority.map((key) => attrs[key]).find(Boolean) || '';
    const resolved = normalizeUrlCandidate(rawValue, baseUrl);
    if (!resolved) continue;
    const inferred = inferDimensionsFromUrl(resolved);
    out.push({
      url: resolved,
      source: 'img',
      pageUrl: baseUrl,
      alt: String(attrs.alt || ''),
      className: String(attrs.class || ''),
      id: String(attrs.id || ''),
      key: '',
      width: Number.parseInt(attrs.width || '', 10) || inferred.width || null,
      height: Number.parseInt(attrs.height || '', 10) || inferred.height || null,
    });
  }
  return out;
}

export function normalizeWebsiteUrlInput(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) {
    throw new Error('Invalid website URL');
  }

  const withProtocol =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;

  const parsed = new URL(withProtocol);
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    throw new Error('Invalid website URL');
  }

  parsed.hash = '';
  return parsed.toString();
}

export function normalizeRootUrl(url) {
  const parsed = new URL(normalizeWebsiteUrlInput(url));
  if (!parsed.pathname) {
    parsed.pathname = '/';
  }
  return parsed.toString();
}

export function getRegistrableDomain(url) {
  try {
    return getDomain(String(url || '').trim()) || null;
  } catch {
    return null;
  }
}

export function normalizeHtmlPageUrl(url, rootUrl) {
  const parsed = new URL(url);
  const exactRoot = String(rootUrl || '').trim();
  const exactCandidate = parsed.toString();

  parsed.hash = '';
  if (parsed.pathname !== '/' && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  if (exactRoot && exactCandidate !== exactRoot) {
    parsed.search = '';
  }

  return parsed.toString();
}

export function isLikelyHtmlPageUrl(url) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return false;
    }
    if (NON_HTML_PAGE_EXTENSION_PATTERN.test(parsed.pathname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSameRegistrableDomainUrl(candidateUrl, rootUrl) {
  const candidateDomain = getRegistrableDomain(candidateUrl);
  const rootDomain = getRegistrableDomain(rootUrl);
  if (!candidateDomain || !rootDomain) {
    return false;
  }
  return candidateDomain === rootDomain;
}

export function filterDiscoveredHtmlPageUrls(urls, {
  rootUrl,
  exactSubmittedRootUrl = null,
  maxCount = 25,
} = {}) {
  const out = [];
  const seen = new Set();

  for (const rawUrl of Array.isArray(urls) ? urls : []) {
    const normalized = normalizeUrlCandidate(rawUrl, rootUrl);
    if (!normalized) continue;
    if (!isLikelyHtmlPageUrl(normalized)) continue;
    if (!isSameRegistrableDomainUrl(normalized, rootUrl)) continue;
    const canonical = normalizeHtmlPageUrl(normalized, exactSubmittedRootUrl || rootUrl);
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
    if (out.length >= maxCount) break;
  }

  return out;
}

export function extractRobotsDirectives(robotsTxt, robotsUrl, userAgent = 'SettroBot') {
  const content = String(robotsTxt || '');
  const parser = robotsParser(robotsUrl, content);
  const sitemapUrls = [];

  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*sitemap\s*:\s*(.+)\s*$/i);
    if (!match) continue;
    const sitemapUrl = normalizeUrlCandidate(match[1], robotsUrl);
    if (!sitemapUrl) continue;
    if (!sitemapUrls.includes(sitemapUrl)) {
      sitemapUrls.push(sitemapUrl);
    }
  }

  return {
    parser,
    sitemapUrls,
    isAllowed(url, { allowSubmittedRoot = false, submittedRootUrl = null } = {}) {
      if (allowSubmittedRoot && submittedRootUrl) {
        const normalizedTarget = normalizeHtmlPageUrl(url, submittedRootUrl);
        const normalizedRoot = normalizeHtmlPageUrl(submittedRootUrl, submittedRootUrl);
        if (normalizedTarget === normalizedRoot) {
          return true;
        }
      }
      const verdict = parser.isAllowed(url, userAgent);
      return verdict !== false;
    },
  };
}

export function parseSitemapXml(xml, baseUrl = null) {
  const content = String(xml || '').trim();
  if (!content) {
    return { urls: [], sitemapUrls: [] };
  }

  const parsed = xmlParser.parse(content);
  const urls = [];
  const sitemapUrls = [];

  const urlsetEntries = toArray(parsed?.urlset?.url);
  for (const entry of urlsetEntries) {
    const location = normalizeUrlCandidate(entry?.loc, baseUrl);
    if (location) {
      urls.push(location);
    }
  }

  const sitemapEntries = toArray(parsed?.sitemapindex?.sitemap);
  for (const entry of sitemapEntries) {
    const location = normalizeUrlCandidate(entry?.loc, baseUrl);
    if (location) {
      sitemapUrls.push(location);
    }
  }

  return {
    urls,
    sitemapUrls,
  };
}

export function extractImageUrlsFromCssValue(cssValue, baseUrl = null) {
  const urls = [];
  const value = String(cssValue || '');
  const regex = /url\(([^)]+)\)/gi;
  let match;
  while ((match = regex.exec(value)) !== null) {
    const raw = String(match[1] || '').replace(/^['"]|['"]$/g, '').trim();
    const normalized = normalizeUrlCandidate(raw, baseUrl);
    if (!normalized) continue;
    if (!urls.includes(normalized)) {
      urls.push(normalized);
    }
  }
  return urls;
}

export function extractPictureImageCandidatesFromHtml(html, baseUrl) {
  const out = [];
  const pictureRegex = /<(?:source|img)\b[^>]*?(?:srcset|src)=["'][^"']+["'][^>]*>/gi;
  let match;
  while ((match = pictureRegex.exec(String(html || ''))) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const candidates = [];

    for (const key of ['srcset', 'data-srcset', 'src', 'data-src']) {
      const rawValue = attrs[key];
      if (!rawValue) continue;
      const entries = key.includes('srcset')
        ? String(rawValue).split(',').map((entry) => entry.trim()).filter(Boolean)
        : [String(rawValue)];

      for (const entry of entries) {
        const rawUrl = entry.split(/\s+/)[0];
        const normalized = normalizeUrlCandidate(rawUrl, baseUrl);
        if (normalized) {
          candidates.push(normalized);
        }
      }
    }

    for (const candidateUrl of candidates) {
      const inferred = inferDimensionsFromUrl(candidateUrl);
      out.push({
        url: candidateUrl,
        source: 'picture_srcset',
        pageUrl: baseUrl,
        alt: String(attrs.alt || ''),
        className: String(attrs.class || ''),
        id: String(attrs.id || ''),
        key: '',
        width: inferred.width,
        height: inferred.height,
      });
    }
  }
  return out;
}

export function extractJsonLdImageCandidatesFromHtml(html, baseUrl) {
  const candidates = [];
  const scriptRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRegex.exec(String(html || ''))) !== null) {
    const rawContent = String(match[1] || '').trim();
    if (!rawContent) continue;

    let parsed;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      continue;
    }

    collectJsonLdImageCandidates(parsed, baseUrl, candidates);
  }

  return dedupeImageCandidates(candidates);
}

function collectJsonLdImageCandidates(value, baseUrl, out) {
  if (!value) return;

  if (typeof value === 'string') {
    const normalized = normalizeUrlCandidate(value, baseUrl);
    if (normalized) {
      const inferred = inferDimensionsFromUrl(normalized);
      out.push({
        url: normalized,
        source: 'json_ld',
        pageUrl: baseUrl,
        alt: '',
        className: '',
        id: '',
        key: '',
        width: inferred.width,
        height: inferred.height,
      });
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      collectJsonLdImageCandidates(entry, baseUrl, out);
    }
    return;
  }

  if (typeof value !== 'object') {
    return;
  }

  if (Object.prototype.hasOwnProperty.call(value, 'image') && value.image) {
    collectJsonLdImageCandidates(value.image, baseUrl, out);
  }

  if (Object.prototype.hasOwnProperty.call(value, 'logo') && value.logo) {
    collectJsonLdImageCandidates(value.logo, baseUrl, out);
  }

  if (typeof value.url === 'string' && (value['@type'] === 'ImageObject' || value['@type'] === 'Image')) {
    collectJsonLdImageCandidates(value.url, baseUrl, out);
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (key === 'image' || key === 'logo' || key === 'url') {
      continue;
    }
    if (nestedValue && typeof nestedValue === 'object') {
      collectJsonLdImageCandidates(nestedValue, baseUrl, out);
    }
  }
}

export function dedupeImageCandidates(candidates = []) {
  const deduped = new Map();
  for (const candidate of candidates) {
    const url = String(candidate?.url || '').trim();
    if (!url) continue;
    const canonicalUrl = canonicalizeImageCandidateUrl(url);
    if (!canonicalUrl) continue;
    if (!deduped.has(canonicalUrl)) {
      deduped.set(canonicalUrl, candidate);
      continue;
    }
    deduped.set(
      canonicalUrl,
      chooseBetterDuplicateCandidate(deduped.get(canonicalUrl), candidate),
    );
  }
  return Array.from(deduped.values());
}

export function isLowValueImageUrl(value) {
  const normalized = String(value || '').toLowerCase();
  if (!normalized) return true;
  return LOW_VALUE_IMAGE_TOKENS.some((token) => normalized.includes(token));
}

export function scoreLogoCandidate(candidate = {}) {
  const haystack = buildCandidateHaystack(candidate);

  let score = 0;
  if (haystack.includes('logo')) score += 70;
  if (haystack.includes('brand')) score += 25;
  if (haystack.includes('header') || haystack.includes('nav')) score += 15;
  if (candidate.source === 'meta' || candidate.source === 'link_icon') score += 10;
  if (haystack.includes('.svg') || String(candidate.url || '').toLowerCase().endsWith('.svg')) score += 20;
  if (haystack.includes('icon') || haystack.includes('favicon') || haystack.includes('sprite')) score -= 45;
  if (haystack.includes('hero') || haystack.includes('banner') || haystack.includes('food')) score -= 20;
  if (candidate.width && candidate.width < 60) score -= 25;
  if (candidate.height && candidate.height < 60) score -= 25;
  return score;
}

export function scoreFoodCandidate(candidate = {}) {
  const haystack = buildCandidateHaystack(candidate);

  let score = 0;
  if (candidate.source === 'meta' || candidate.source === 'css_background') score += 10;
  if (haystack.includes('hero') || haystack.includes('banner') || haystack.includes('cover')) score += 35;
  if (FOOD_CANDIDATE_TOKENS.some((token) => haystack.includes(token))) {
    score += 35;
  }
  if (Number(candidate.width || 0) >= 800 || Number(candidate.height || 0) >= 450) score += 20;
  if (Number(candidate.width || 0) > 0 && Number(candidate.width || 0) < 220) score -= 45;
  if (Number(candidate.height || 0) > 0 && Number(candidate.height || 0) < 120) score -= 45;
  if (haystack.includes('logo') || haystack.includes('icon') || haystack.includes('favicon') || haystack.includes('brandmark')) score -= 50;
  if (String(candidate.url || '').toLowerCase().endsWith('.svg')) score -= 25;
  return score;
}

export function scoreInteriorCandidate(candidate = {}) {
  const haystack = buildCandidateHaystack(candidate);
  let score = 0;

  if (
    candidate.source === 'meta' ||
    candidate.source === 'css_background' ||
    candidate.source === 'picture_srcset'
  ) {
    score += 10;
  }
  if (Number(candidate.width || 0) >= 900 || Number(candidate.height || 0) >= 600) {
    score += 25;
  }
  if (Number(candidate.width || 0) > 0 && Number(candidate.width || 0) < 320) score -= 35;
  if (Number(candidate.height || 0) > 0 && Number(candidate.height || 0) < 220) score -= 35;

  for (const token of INTERIOR_POSITIVE_TOKENS) {
    if (haystack.includes(token)) score += 18;
  }
  for (const token of INTERIOR_NEGATIVE_TOKENS) {
    if (haystack.includes(token)) score -= 22;
  }

  if (scoreLogoCandidate(candidate) >= 60) score -= 70;
  if (scoreFoodCandidate(candidate) >= 75) score -= 55;
  if (String(candidate.url || '').toLowerCase().endsWith('.svg')) score -= 50;

  return score;
}

export function rankAssetCandidates(candidates = []) {
  const normalized = dedupeImageCandidates(candidates).filter((candidate) => {
    const url = String(candidate?.url || '').trim();
    return url && !isLowValueImageUrl(url);
  });

  const rankedLogos = [...normalized].sort((left, right) => {
    const diff = scoreLogoCandidate(right) - scoreLogoCandidate(left);
    if (diff !== 0) return diff;
    return String(left.url || '').localeCompare(String(right.url || ''));
  });

  const rankedFood = normalized
    .map((candidate) => ({
      candidate,
      foodScore: scoreFoodCandidate(candidate),
    }))
    .filter(({ candidate, foodScore }) => scoreLogoCandidate(candidate) < 60 && foodScore > 0)
    .sort((left, right) => {
      const diff = right.foodScore - left.foodScore;
      if (diff !== 0) return diff;
      return String(left.candidate.url || '').localeCompare(String(right.candidate.url || ''));
    })
    .map(({ candidate }) => candidate);

  const rankedInteriors = normalized
    .map((candidate) => ({
      candidate,
      interiorScore: scoreInteriorCandidate(candidate),
    }))
    .filter(({ candidate, interiorScore }) => scoreLogoCandidate(candidate) < 60 && interiorScore > 0)
    .sort((left, right) => {
      const diff = right.interiorScore - left.interiorScore;
      if (diff !== 0) return diff;
      return String(left.candidate.url || '').localeCompare(String(right.candidate.url || ''));
    })
    .map(({ candidate }) => candidate);

  return {
    rankedLogos,
    rankedFood,
    rankedInteriors,
    topLogo: rankedLogos[0] || null,
    topFood: rankedFood[0] || null,
    topInterior: rankedInteriors[0] || null,
    heroImages: rankedFood.slice(0, 5).map((candidate) => candidate.url),
  };
}

export function buildActivationImageCandidates(candidates = [], {
  foodLimit = 25,
  fallbackLimit = 25,
} = {}) {
  const normalized = dedupeImageCandidates(candidates).filter((candidate) => {
    const url = String(candidate?.url || '').trim().toLowerCase();
    return Boolean(url) && !url.endsWith('.svg') && !isLowValueImageUrl(url);
  });

  const scoredFood = normalized
    .filter((candidate) => scoreLogoCandidate(candidate) < 60)
    .sort((left, right) => {
      const diff = scoreFoodCandidate(right) - scoreFoodCandidate(left);
      if (diff !== 0) return diff;
      return String(left.url || '').localeCompare(String(right.url || ''));
    });

  const foodCandidates = scoredFood.slice(0, foodLimit).map((candidate) => candidate.url);
  const fallbackCandidates = normalized
    .map((candidate) => candidate.url)
    .filter((url) => !foodCandidates.includes(url))
    .slice(0, fallbackLimit);

  return {
    food_image_candidates: foodCandidates,
    fallback_image_candidates: fallbackCandidates,
    image_scan_summary: {
      provider: 'crawlee_playwright_v1',
      total_candidates: normalized.length,
      food_candidate_count: foodCandidates.length,
      fallback_candidate_count: fallbackCandidates.length,
      crawled_page_count: null,
      generated_at: new Date().toISOString(),
    },
  };
}

export function applyVerifiedFoodSelection(activation = {}, verifiedFoodUrls = []) {
  const existingCandidates = Array.isArray(activation.food_image_candidates)
    ? activation.food_image_candidates
    : [];
  const orderedCandidates = [];
  const seen = new Set();

  const pushCandidate = (value) => {
    const url = String(value || '').trim();
    if (!url) return;
    const canonicalUrl = canonicalizeImageCandidateUrl(url);
    if (!canonicalUrl || seen.has(canonicalUrl)) return;
    seen.add(canonicalUrl);
    orderedCandidates.push(url);
  };

  for (const candidateUrl of Array.isArray(verifiedFoodUrls) ? verifiedFoodUrls : []) {
    pushCandidate(candidateUrl);
  }

  const nextFoodCandidates = orderedCandidates.length > 0
    ? orderedCandidates
    : existingCandidates;

  return {
    ...activation,
    food_image_candidates: nextFoodCandidates,
    image_scan_summary: {
      ...(activation?.image_scan_summary && typeof activation.image_scan_summary === 'object'
        ? activation.image_scan_summary
        : {}),
      food_candidate_count: nextFoodCandidates.length,
    },
  };
}

export function applyVerifiedInteriorSelection(activation = {}, verifiedInteriorUrl = null) {
  const existingCandidates = Array.isArray(activation.interior_image_candidates)
    ? activation.interior_image_candidates
    : [];
  const orderedCandidates = [];
  const seen = new Set();

  const pushCandidate = (value) => {
    const url = String(value || '').trim();
    if (!url) return;
    const canonicalUrl = canonicalizeImageCandidateUrl(url);
    if (!canonicalUrl || seen.has(canonicalUrl)) return;
    seen.add(canonicalUrl);
    orderedCandidates.push(url);
  };

  pushCandidate(verifiedInteriorUrl);
  for (const candidateUrl of existingCandidates) {
    pushCandidate(candidateUrl);
  }

  const defaultInteriorImageUrl = orderedCandidates[0] || null;

  return {
    ...activation,
    interior_image_candidates: orderedCandidates,
    default_interior_image_url: defaultInteriorImageUrl,
    interior_selection_mode: defaultInteriorImageUrl ? 'auto_ranked' : null,
    image_scan_summary: {
      ...(activation?.image_scan_summary && typeof activation.image_scan_summary === 'object'
        ? activation.image_scan_summary
        : {}),
      interior_candidate_count: orderedCandidates.length,
      default_interior_image_url: defaultInteriorImageUrl,
    },
  };
}

export function classifyLinkCollections(links = [], rootUrl = null) {
  const socialLinks = {};
  const menuLinks = [];
  const orderLinks = [];
  const galleryLinks = [];
  const aboutLinks = [];

  for (const link of Array.isArray(links) ? links : []) {
    const href = normalizeUrlCandidate(link?.href, rootUrl);
    if (!href) continue;

    const text = normalizeWhitespace(link?.text || '');
    const haystack = `${href} ${text}`.toLowerCase();

    try {
      const host = new URL(href).hostname.toLowerCase();
      for (const socialHost of SOCIAL_HOSTS) {
        if (host === socialHost || host.endsWith(`.${socialHost}`)) {
          if (!socialLinks[socialHost]) {
            socialLinks[socialHost] = href;
          }
        }
      }
    } catch {
      // noop
    }

    if (MENU_LINK_TOKENS.some((token) => haystack.includes(token))) {
      menuLinks.push(href);
    }
    if (ORDER_LINK_TOKENS.some((token) => haystack.includes(token))) {
      orderLinks.push(href);
    }
    if (GALLERY_LINK_TOKENS.some((token) => haystack.includes(token))) {
      galleryLinks.push(href);
    }
    if (ABOUT_LINK_TOKENS.some((token) => haystack.includes(token))) {
      aboutLinks.push(href);
    }
  }

  return {
    socialLinks: {
      facebook: socialLinks['facebook.com'] || null,
      instagram: socialLinks['instagram.com'] || null,
      yelp: socialLinks['yelp.com'] || null,
      twitter: socialLinks['x.com'] || socialLinks['twitter.com'] || null,
      tiktok: socialLinks['tiktok.com'] || null,
    },
    menuLinks: [...new Set(menuLinks)],
    orderLinks: [...new Set(orderLinks)],
    galleryLinks: [...new Set(galleryLinks)],
    aboutLinks: [...new Set(aboutLinks)],
  };
}

import { getLatestSuccessfulCrawlResult } from './website-crawl.js';
import logger from './logger.js';

function parseLooseJson(value) {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeWebsiteUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeImageUrl(raw, baseUrl = null) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveStoredAssetData(restaurant) {
  const stored = parseLooseJson(restaurant?.scraped_brand_data) || {};
  const storedSource = normalizeWebsiteUrl(stored.sourceUrl) || normalizeWebsiteUrl(restaurant?.existing_website_url);
  const storedLogo = normalizeImageUrl(stored.logoUrl, storedSource || undefined);
  const storedHeroImages = Array.isArray(stored.heroImages)
    ? stored.heroImages.map((entry) => normalizeImageUrl(entry, storedSource || undefined)).filter(Boolean)
    : [];

  return {
    stored,
    storedSource,
    storedLogo,
    storedHeroImages,
    storedHero: storedHeroImages[0] || null,
  };
}

function buildBrandAssetsFromCrawlJob(job, storedData) {
  const result = parseLooseJson(job?.result_json) || {};
  const brandData = parseLooseJson(result?.brandData) || {};
  const websiteUrl =
    normalizeWebsiteUrl(result?.website_url) ||
    normalizeWebsiteUrl(brandData?.sourceUrl) ||
    storedData.storedSource ||
    null;
  const logoUrl =
    normalizeImageUrl(result?.brand_logo_source_url, websiteUrl || undefined) ||
    normalizeImageUrl(result?.logoUrl, websiteUrl || undefined) ||
    normalizeImageUrl(brandData?.logoUrl, websiteUrl || undefined) ||
    storedData.storedLogo ||
    null;
  const heroImages = Array.isArray(result?.heroImages)
    ? result.heroImages.map((entry) => normalizeImageUrl(entry, websiteUrl || undefined)).filter(Boolean)
    : Array.isArray(brandData?.heroImages)
      ? brandData.heroImages.map((entry) => normalizeImageUrl(entry, websiteUrl || undefined)).filter(Boolean)
      : storedData.storedHeroImages;

  return {
    websiteUrl,
    logoUrl,
    heroImageUrl: heroImages[0] || storedData.storedHero || null,
    brandData: {
      ...storedData.stored,
      ...brandData,
      sourceUrl: websiteUrl || storedData.storedSource || null,
      logoUrl: logoUrl || storedData.storedLogo || null,
      heroImages: heroImages.length > 0 ? heroImages : storedData.storedHeroImages,
    },
  };
}

export async function resolveRestaurantBrandAssets(restaurant, context = {}) {
  const storedData = resolveStoredAssetData(restaurant);
  const latestCrawlJob = await getLatestSuccessfulCrawlResult(restaurant.id).catch((error) => {
    logger.warn('brand_assets_latest_crawl_lookup_failed', {
      ...context,
      restaurant_id: restaurant?.id || null,
      error: error?.message || 'latest_crawl_lookup_failed',
    });
    return null;
  });

  if (latestCrawlJob) {
    const crawlAssets = buildBrandAssetsFromCrawlJob(latestCrawlJob, storedData);
    logger.debug('brand_assets_resolved_from_crawl_job', {
      ...context,
      restaurant_id: restaurant?.id || null,
      website_crawl_job_id: latestCrawlJob.id,
      has_logo: Boolean(crawlAssets.logoUrl),
      has_hero: Boolean(crawlAssets.heroImageUrl),
    });
    return {
      ...crawlAssets,
      scraped: true,
    };
  }

  return {
    websiteUrl: storedData.storedSource || null,
    logoUrl: storedData.storedLogo || null,
    heroImageUrl: storedData.storedHero || null,
    brandData: storedData.stored,
    scraped: false,
  };
}

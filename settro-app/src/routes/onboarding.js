/**
 * Onboarding API Routes
 *
 * Handles A2P onboarding tasks including website scraping and copy generation.
 * Generates A2P-compliant multi-page websites using templates.
 */

import express from 'express';
import { randomUUID } from 'crypto';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import {
  resolveAndStoreBrandLogo,
  storeUploadedBrandLogo,
} from '../services/brand-logo-service.js';

const router = express.Router();
const INTERNAL_API_KEY = String(process.env.INTERNAL_API_KEY || '').trim();

async function getRestaurantForWebsiteCrawl(restaurantId) {
  const result = await query(
    'SELECT id, name, dba_name, legal_business_name FROM restaurants WHERE id = $1 LIMIT 1',
    [restaurantId],
  );
  return result.rows[0] || null;
}

function requireInternalApiKey(req, res) {
  const auth = String(req.headers.authorization || '').trim();
  if (!INTERNAL_API_KEY || auth !== `Bearer ${INTERNAL_API_KEY}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

const SCRAPE_OPTIONAL_BRAND_LOGO_COLUMNS = [
  'brand_logo_path',
  'brand_logo_source_url',
  'brand_logo_status',
  'brand_logo_error',
  'brand_logo_updated_at',
];

const MANUAL_UPLOAD_OPTIONAL_BRAND_LOGO_COLUMNS = [
  'brand_logo_path',
  'brand_logo_source_url',
  'brand_logo_status',
  'brand_logo_error',
  'brand_logo_updated_at',
];

function getMissingRestaurantsColumn(error) {
  const code = String(error?.code || '').trim();
  if (code !== '42703') {
    return null;
  }

  const message = String(error?.message || '').toLowerCase();
  if (!message.includes('does not exist')) {
    return null;
  }

  const relationScoped = message.match(/column\s+"?([a-z0-9_]+)"?\s+of\s+relation\s+"?restaurants"?\s+does not exist/i);
  if (relationScoped?.[1]) {
    return relationScoped[1].toLowerCase();
  }

  const genericMatch = message.match(/column\s+"?([a-z0-9_]+)"?\s+does not exist/i);
  return genericMatch?.[1] ? genericMatch[1].toLowerCase() : null;
}

async function runBrandLogoUpdateWithCompatibility({
  restaurantId,
  context,
  optionalColumns,
  buildStatement,
}) {
  const activeOptionalColumns = new Set(optionalColumns);

  while (true) {
    const statement = buildStatement(activeOptionalColumns);
    if (!statement) {
      logger.warn('[BrandLogo] No compatible brand logo columns available; skipping update', {
        restaurantId,
        context,
      });
      return;
    }

    try {
      await query(statement.sql, statement.values);
      return;
    } catch (error) {
      const missingColumn = getMissingRestaurantsColumn(error);
      if (!missingColumn || !activeOptionalColumns.has(missingColumn)) {
        throw error;
      }

      activeOptionalColumns.delete(missingColumn);
      logger.warn('[BrandLogo] Missing brand logo column; retrying compatibility update', {
        restaurantId,
        context,
        missingColumn,
        remainingColumns: [...activeOptionalColumns],
        code: error?.code || null,
      });
    }
  }
}

function buildScrapeBrandLogoUpdateStatement({
  restaurantId,
  safeUrl,
  fullBrandData,
  logoResolution,
  activeOptionalColumns,
}) {
  const values = [safeUrl, JSON.stringify(fullBrandData)];
  const assignments = [
    'existing_website_url = $1',
    'scraped_brand_data = $2',
  ];

  if (activeOptionalColumns.has('brand_logo_path')) {
    assignments.push(`brand_logo_path = $${values.length + 1}`);
    values.push(logoResolution.brandLogoPath);
  }

  if (activeOptionalColumns.has('brand_logo_source_url')) {
    assignments.push(`brand_logo_source_url = $${values.length + 1}`);
    values.push(logoResolution.brandLogoSourceUrl);
  }

  if (activeOptionalColumns.has('brand_logo_status')) {
    assignments.push(`brand_logo_status = $${values.length + 1}`);
    values.push(logoResolution.status);
  }

  if (activeOptionalColumns.has('brand_logo_error')) {
    assignments.push(`brand_logo_error = $${values.length + 1}`);
    values.push(logoResolution.brandLogoError);
  }

  if (activeOptionalColumns.has('brand_logo_updated_at')) {
    assignments.push(`brand_logo_updated_at = CASE WHEN $${values.length + 1} = 'ready' THEN NOW() ELSE brand_logo_updated_at END`);
    values.push(logoResolution.status);
  }

  values.push(restaurantId);
  return {
    sql: `UPDATE restaurants
       SET ${assignments.join(',\n           ')}
       WHERE id = $${values.length}`,
    values,
  };
}

function buildManualUploadBrandLogoUpdateStatement({
  restaurantId,
  stored,
  activeOptionalColumns,
}) {
  const assignments = [];
  const values = [];

  if (activeOptionalColumns.has('brand_logo_path')) {
    assignments.push(`brand_logo_path = $${values.length + 1}`);
    values.push(stored.brandLogoPath);
  }

  if (activeOptionalColumns.has('brand_logo_source_url')) {
    assignments.push(`brand_logo_source_url = $${values.length + 1}`);
    values.push(stored.brandLogoSourceUrl);
  }

  if (activeOptionalColumns.has('brand_logo_status')) {
    assignments.push("brand_logo_status = 'ready'");
  }

  if (activeOptionalColumns.has('brand_logo_error')) {
    assignments.push('brand_logo_error = NULL');
  }

  if (activeOptionalColumns.has('brand_logo_updated_at')) {
    assignments.push('brand_logo_updated_at = NOW()');
  }

  if (assignments.length === 0) {
    return null;
  }

  values.push(restaurantId);
  return {
    sql: `UPDATE restaurants
       SET ${assignments.join(',\n           ')}
       WHERE id = $${values.length}`,
    values,
  };
}

function buildBrandLogoResolutionUpdateStatement({
  restaurantId,
  websiteUrl,
  logoResolution,
  activeOptionalColumns,
}) {
  const assignments = ['existing_website_url = COALESCE($1, existing_website_url)'];
  const values = [websiteUrl || null];

  if (activeOptionalColumns.has('brand_logo_path')) {
    assignments.push(`brand_logo_path = $${values.length + 1}`);
    values.push(logoResolution.brandLogoPath);
  }

  if (activeOptionalColumns.has('brand_logo_source_url')) {
    assignments.push(`brand_logo_source_url = $${values.length + 1}`);
    values.push(logoResolution.brandLogoSourceUrl);
  }

  if (activeOptionalColumns.has('brand_logo_status')) {
    assignments.push(`brand_logo_status = $${values.length + 1}`);
    values.push(logoResolution.status);
  }

  if (activeOptionalColumns.has('brand_logo_error')) {
    assignments.push(`brand_logo_error = $${values.length + 1}`);
    values.push(logoResolution.brandLogoError);
  }

  if (activeOptionalColumns.has('brand_logo_updated_at')) {
    assignments.push('brand_logo_updated_at = NOW()');
  }

  values.push(restaurantId);
  return {
    sql: `UPDATE restaurants
       SET ${assignments.join(',\n           ')}
       WHERE id = $${values.length}`,
    values,
  };
}

async function updateRestaurantBrandLogoFromScrape({
  restaurantId,
  safeUrl,
  fullBrandData,
  logoResolution,
}) {
  await runBrandLogoUpdateWithCompatibility({
    restaurantId,
    context: 'scrape',
    optionalColumns: SCRAPE_OPTIONAL_BRAND_LOGO_COLUMNS,
    buildStatement: activeOptionalColumns =>
      buildScrapeBrandLogoUpdateStatement({
        restaurantId,
        safeUrl,
        fullBrandData,
        logoResolution,
        activeOptionalColumns,
      }),
  });
}

async function updateRestaurantBrandLogoFromManualUpload({
  restaurantId,
  stored,
}) {
  await runBrandLogoUpdateWithCompatibility({
    restaurantId,
    context: 'manual_upload',
    optionalColumns: MANUAL_UPLOAD_OPTIONAL_BRAND_LOGO_COLUMNS,
    buildStatement: activeOptionalColumns =>
      buildManualUploadBrandLogoUpdateStatement({
        restaurantId,
        stored,
        activeOptionalColumns,
      }),
  });
}

async function updateRestaurantBrandLogoFromResolution({
  restaurantId,
  websiteUrl,
  logoResolution,
}) {
  await runBrandLogoUpdateWithCompatibility({
    restaurantId,
    context: 'internal_resolution',
    optionalColumns: SCRAPE_OPTIONAL_BRAND_LOGO_COLUMNS,
    buildStatement: activeOptionalColumns =>
      buildBrandLogoResolutionUpdateStatement({
        restaurantId,
        websiteUrl,
        logoResolution,
        activeOptionalColumns,
      }),
  });
}

router.post('/internal/brand-logo/process', async (req, res) => {
  try {
    if (!requireInternalApiKey(req, res)) {
      return;
    }

    const { restaurantId, websiteUrl, selectedLogoUrl } = req.body || {};
    if (!restaurantId || !websiteUrl || !selectedLogoUrl) {
      return res.status(400).json({
        error: 'Missing restaurantId, websiteUrl, or selectedLogoUrl',
      });
    }

    const restaurant = await getRestaurantForWebsiteCrawl(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const logoResolution = await resolveAndStoreBrandLogo({
      restaurantId,
      websiteUrl,
      html: '',
      fallbackCandidates: [selectedLogoUrl],
    });

    await updateRestaurantBrandLogoFromResolution({
      restaurantId,
      websiteUrl,
      logoResolution,
    });

    return res.json({
      brand_logo_status: logoResolution.status,
      brand_logo_url: logoResolution.brandLogoUrl,
      brand_logo_path: logoResolution.brandLogoPath,
      brand_logo_source_url: logoResolution.brandLogoSourceUrl,
      brand_logo_error: logoResolution.brandLogoError,
    });
  } catch (error) {
    logger.error('Internal brand-logo processing error', error);
    captureException(error, { route: 'onboarding/internal/brand-logo/process', restaurantId: req.body?.restaurantId });
    return res.status(500).json({
      error: error.message || 'Failed to process brand logo',
    });
  }
});

/**
 * POST /onboarding/upload-logo
 *
 * Stores a manually uploaded brand logo in Settro-managed storage.
 */
router.post('/upload-logo', async (req, res) => {
  try {
    const { restaurantId, logoDataUrl } = req.body || {};

    if (!restaurantId || !logoDataUrl) {
      return res.status(400).json({ error: 'Missing restaurantId or logoDataUrl' });
    }

    const result = await query(
      'SELECT id FROM restaurants WHERE id = $1 LIMIT 1',
      [restaurantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const stored = await storeUploadedBrandLogo({ restaurantId, logoDataUrl });

    await updateRestaurantBrandLogoFromManualUpload({
      restaurantId,
      stored,
    });

    return res.json({
      success: true,
      brand_logo_status: stored.status,
      brand_logo_url: stored.brandLogoUrl,
      brand_logo_path: stored.brandLogoPath,
      brand_logo_source_url: stored.brandLogoSourceUrl,
      brand_logo_error: stored.brandLogoError,
    });
  } catch (error) {
    logger.error('Logo upload error', error);
    captureException(error, { route: 'onboarding/upload-logo', restaurantId: req.body?.restaurantId });
    return res.status(500).json({
      error: error.message || 'Failed to upload brand logo',
    });
  }
});

/**
 * POST /onboarding/generate-website
 *
 * Queues website generation + provisioning in @settro/agency workflow.
 */
router.post('/generate-website', async (req, res) => {
  const correlationId = randomUUID();
  try {
    const { restaurantId, force, source } = req.body;
    const forceRegeneration = force === true || String(force).toLowerCase() === 'true';
    const requestSource = String(source || 'onboarding_generate_website').trim() || 'onboarding_generate_website';
    logger.info('onboarding_generate_website_requested', {
      route: 'onboarding/generate-website',
      restaurantId,
      force_regeneration: forceRegeneration,
      source: requestSource,
      correlationId,
    });

    if (!restaurantId) {
      logger.warn('onboarding_generate_website_missing_restaurant', {
        route: 'onboarding/generate-website',
      });
      return res.status(400).json({ error: 'Missing restaurantId' });
    }

    const result = await query(
      `
      SELECT id, website_slug, onboarding_completed, subscription_plan, existing_website_url
      FROM restaurants
      WHERE id = $1
      LIMIT 1
    `,
      [restaurantId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const restaurant = result.rows[0];
    const hasWebsiteUrl = String(restaurant.existing_website_url || '').trim().length > 0;

    if (!restaurant.onboarding_completed && !hasWebsiteUrl) {
      return res.status(400).json({
        error: 'Website URL is required before completing onboarding.',
      });
    }

    const eligibleForAutomation =
      Boolean(restaurant.onboarding_completed) &&
      ['growth', 'scale'].includes(String(restaurant.subscription_plan || '').toLowerCase());
    logger.info('onboarding_generate_website_status', {
      route: 'onboarding/generate-website',
      restaurantId,
      eligibleForAutomation,
      force_regeneration: forceRegeneration,
      source: requestSource,
      correlationId,
    });

    const queueResult = await query(
      `INSERT INTO agency_outbox (event_type, restaurant_id, payload, idempotency_key, status)
       VALUES (
         'restaurant.agency.setup.requested',
         $1::uuid,
         jsonb_build_object(
           'source', $3::text,
           'force', $4::boolean,
           'correlation_id', $2::text,
           'request_id', $2::text
         ),
         'restaurant.agency.setup.requested:' || $1::text || ':' || $2::text,
         'pending'
       )
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [restaurantId, correlationId, requestSource, forceRegeneration],
    );
    const inserted = queueResult.rowCount === null || queueResult.rowCount === undefined ? true : queueResult.rowCount > 0;
    logger.info('onboarding_generate_website_enqueue_result', {
      route: 'onboarding/generate-website',
      restaurantId,
      correlationId,
      inserted,
      force_regeneration: forceRegeneration,
      source: requestSource,
      row_count: queueResult.rowCount || 0,
    });

    await query(
      `UPDATE restaurants
       SET agency_setup_status = CASE
             WHEN onboarding_completed IS TRUE AND COALESCE(subscription_plan, '') IN ('growth', 'scale')
               THEN 'queued'
             ELSE agency_setup_status
           END,
           updated_at = NOW()
       WHERE id = $1`,
      [restaurantId],
    );
    logger.info('onboarding_generate_website_queued', {
      route: 'onboarding/generate-website',
      restaurantId,
      correlationId,
      eligibleForAutomation,
      force_regeneration: forceRegeneration,
      source: requestSource,
    });

    res.json({
      success: true,
      queued: true,
      slug: restaurant.website_slug || null,
      publicUrl: restaurant.website_slug ? `/r/${restaurant.website_slug}` : null,
      message: 'Website generation queued in agency workflow',
      eligibleForAutomation,
    });
  } catch (error) {
    logger.error('Website generation error', error);
    captureException(error, { route: 'onboarding/generate-website', restaurantId: req.body.restaurantId });
    res.status(500).json({
      error: error.message || 'Failed to generate website',
    });
  }
});

export default router;

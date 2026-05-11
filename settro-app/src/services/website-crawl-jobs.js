import { query } from '../db/pool.js';

export const WEBSITE_CRAWL_RESULT_TTL_HOURS = Math.max(
  24,
  Number(process.env.WEBSITE_CRAWL_RESULT_TTL_HOURS || 24 * 7),
);

export function normalizeWebsiteCrawlPurpose(value, fallback = 'activation_assets') {
  const normalized = String(value || '').trim().toLowerCase().replace(/[^a-z0-9:_-]+/g, '_');
  return normalized || fallback;
}

export function normalizeWebsiteCrawlUrl(value) {
  const trimmed = String(value || '').trim();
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

export function normalizeWebsiteCrawlRootUrl(value) {
  const parsed = new URL(normalizeWebsiteCrawlUrl(value));
  if (!parsed.pathname) {
    parsed.pathname = '/';
  }
  return parsed.toString();
}

function parseLooseJson(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function serializeWebsiteCrawlJob(job) {
  if (!job) return null;
  const diagnostics = parseLooseJson(job.diagnostics_json) || {};
  const progress = diagnostics?.progress || null;
  const result = parseLooseJson(job.result_json) || null;

  const base = {
    jobId: job.id,
    status: job.status,
    startedAt: job.started_at || null,
    errorCode: job.error_code || null,
    errorMessage: job.error_message || null,
    diagnostics,
  };

  const payload =
    result && typeof result === 'object'
      ? {
          ...base,
          ...result,
        }
      : { ...base };

  if (job.status !== 'succeeded') {
    return {
      ...payload,
      progress,
    };
  }

  return payload;
}

export async function getWebsiteCrawlJobById(jobId) {
  const result = await query(
    `SELECT *
     FROM website_crawl_jobs
     WHERE id = $1
     LIMIT 1`,
    [jobId],
  );
  return result.rows[0] || null;
}

export async function getLatestWebsiteCrawlJob({
  restaurantId,
  purpose,
  normalizedRootUrl = null,
  reusableOnly = false,
}) {
  const values = [restaurantId, normalizeWebsiteCrawlPurpose(purpose)];
  const filters = [
    'restaurant_id = $1',
    'purpose = $2',
    `created_at >= NOW() - (($${values.length + 1}::text || ' hours')::interval)`,
    "status <> 'cancelled'",
  ];
  values.push(String(WEBSITE_CRAWL_RESULT_TTL_HOURS));

  if (normalizedRootUrl) {
    values.push(normalizedWebsiteCrawlRootUrlOrValue(normalizedRootUrl));
    filters.push(`normalized_root_url = $${values.length}`);
  }

  if (reusableOnly) {
    filters.push("status IN ('queued', 'running', 'succeeded')");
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

function normalizedWebsiteCrawlRootUrlOrValue(value) {
  try {
    return normalizeWebsiteCrawlRootUrl(value);
  } catch {
    return String(value || '').trim();
  }
}

export async function enqueueWebsiteCrawlJob({
  restaurantId,
  requestedByUserId = null,
  websiteUrl,
  purpose = 'activation_assets',
  force = false,
  correlationId,
}) {
  const normalizedWebsiteUrl = normalizeWebsiteCrawlUrl(websiteUrl);
  const normalizedRootUrl = normalizeWebsiteCrawlRootUrl(normalizedWebsiteUrl);
  const normalizedPurpose = normalizeWebsiteCrawlPurpose(purpose);

  if (!force) {
    const existing = await getLatestWebsiteCrawlJob({
      restaurantId,
      purpose: normalizedPurpose,
      normalizedRootUrl,
      reusableOnly: true,
    });
    if (existing) {
      return existing;
    }
  }

  const insertResult = await query(
    `INSERT INTO website_crawl_jobs (
       restaurant_id,
       requested_by_user_id,
       website_url,
       normalized_root_url,
       purpose,
       status,
       correlation_id
     ) VALUES (
       $1,
       $2,
       $3,
       $4,
       $5,
       'queued',
       $6
     )
     RETURNING *`,
    [
      restaurantId,
      requestedByUserId || null,
      normalizedWebsiteUrl,
      normalizedRootUrl,
      normalizedPurpose,
      correlationId,
    ],
  );

  return insertResult.rows[0] || null;
}

import { createHash } from 'crypto';

const API_BASE = 'https://api.vercel.com';
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRequiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`${name} is required for Vercel domain automation`);
  }
  return value;
}

function getToken() {
  return getRequiredEnv('VERCEL_API_TOKEN');
}

function getTeamId() {
  return getRequiredEnv('VERCEL_TEAM_ID');
}

function withTeamQuery(path) {
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}teamId=${encodeURIComponent(getTeamId())}`;
}

function toNumber(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function requestVercel(method, path, { body, headers = {}, raw = false, maxAttempts = 4 } = {}) {
  const url = `${API_BASE}${withTeamQuery(path)}`;

  let attempt = 0;
  while (attempt < maxAttempts) {
    attempt += 1;
    try {
      const response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${getToken()}`,
          ...headers,
        },
        body,
      });

      if (!response.ok) {
        const contentType = String(response.headers.get('content-type') || '');
        let errorPayload = null;
        if (contentType.includes('application/json')) {
          errorPayload = await response.json().catch(() => null);
        } else {
          errorPayload = await response.text().catch(() => null);
        }
        const message =
          errorPayload?.error?.message ||
          errorPayload?.message ||
          errorPayload?.error ||
          (typeof errorPayload === 'string' ? errorPayload : null) ||
          `Vercel API request failed (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        error.details = errorPayload;

        if (RETRYABLE_STATUS.has(response.status) && attempt < maxAttempts) {
          const backoffMs = Math.min(10_000, 300 * (2 ** (attempt - 1))) + Math.round(Math.random() * 250);
          await sleep(backoffMs);
          continue;
        }
        throw error;
      }

      if (raw) {
        return response;
      }

      const text = await response.text();
      if (!text) return {};
      try {
        return JSON.parse(text);
      } catch {
        return {};
      }
    } catch (error) {
      const status = Number(error?.status || 0);
      const retryable = !status || RETRYABLE_STATUS.has(status);
      if (!retryable || attempt >= maxAttempts) {
        throw error;
      }
      const backoffMs = Math.min(10_000, 300 * (2 ** (attempt - 1))) + Math.round(Math.random() * 250);
      await sleep(backoffMs);
    }
  }

  throw new Error('Vercel API retries exhausted');
}

export function sha1Hex(content) {
  return createHash('sha1').update(content).digest('hex');
}

export async function getBulkDomainAvailability(domains) {
  const payload = {
    domains: Array.from(new Set((domains || []).map((value) => String(value || '').trim().toLowerCase()).filter(Boolean))).slice(0, 50),
  };
  if (!payload.domains.length) return [];
  const data = await requestVercel('POST', '/v1/registrar/domains/availability', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return Array.isArray(data?.results) ? data.results : [];
}

export async function getDomainPrice(domain) {
  const normalized = String(domain || '').trim().toLowerCase();
  if (!normalized) throw new Error('Domain is required for price lookup');
  return requestVercel('GET', `/v1/registrar/domains/${encodeURIComponent(normalized)}/price`);
}

export async function getContactInfoSchema(domain) {
  const normalized = String(domain || '').trim().toLowerCase();
  if (!normalized) throw new Error('Domain is required for contact info schema');
  return requestVercel('GET', `/v1/registrar/domains/${encodeURIComponent(normalized)}/contact-info/schema`);
}

export async function buySingleDomain(domain, payload) {
  const normalized = String(domain || '').trim().toLowerCase();
  if (!normalized) throw new Error('Domain is required for domain purchase');
  return requestVercel('POST', `/v1/registrar/domains/${encodeURIComponent(normalized)}/buy`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function getDomainOrder(orderId) {
  const normalized = String(orderId || '').trim();
  if (!normalized) throw new Error('Order ID is required');
  return requestVercel('GET', `/v1/registrar/orders/${encodeURIComponent(normalized)}`);
}

export async function getProject(idOrName) {
  const normalized = String(idOrName || '').trim();
  if (!normalized) throw new Error('Project ID or name is required');
  return requestVercel('GET', `/v9/projects/${encodeURIComponent(normalized)}`);
}

export async function createProject(name) {
  const normalized = String(name || '').trim();
  if (!normalized) throw new Error('Project name is required');
  return requestVercel('POST', '/v11/projects', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: normalized }),
  });
}

export async function ensureProjectByName(name) {
  const normalized = String(name || '').trim();
  if (!normalized) throw new Error('Project name is required');
  try {
    return await createProject(normalized);
  } catch (error) {
    if (Number(error?.status) !== 409 && Number(error?.status) !== 400) {
      throw error;
    }
    return getProject(normalized);
  }
}

export async function uploadDeploymentFile({ content, sha1 }) {
  const rawContent = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content || '');
  const digest = String(sha1 || '').trim().toLowerCase() || sha1Hex(rawContent);
  await requestVercel('POST', '/v2/files', {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(rawContent.length),
      'x-vercel-digest': digest,
      'x-now-digest': digest,
      'x-now-size': String(rawContent.length),
    },
    body: rawContent,
  });
  return {
    sha: digest,
    size: rawContent.length,
  };
}

export async function createDeployment({
  name,
  project,
  target = 'production',
  files,
  meta = {},
  projectSettings = null,
}) {
  const body = {
    name,
    project,
    target,
    files,
    meta,
  };
  if (projectSettings && typeof projectSettings === 'object') {
    body.projectSettings = projectSettings;
  }

  return requestVercel('POST', '/v13/deployments', {
    // Required for first deployment on newly created projects when relying on auto detection.
    // https://vercel.com/docs/rest-api/reference/endpoints/deployments/create-a-new-deployment
    // Error guidance: use skipAutoDetectionConfirmation=1 when projectSettings is omitted.
    // Team ID is appended by requestVercel().
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function createDeploymentWithAutoDetection({
  name,
  project,
  target = 'production',
  files,
  meta = {},
}) {
  return requestVercel('POST', '/v13/deployments?skipAutoDetectionConfirmation=1', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      project,
      target,
      files,
      meta,
    }),
  });
}

export async function addProjectDomain(projectIdOrName, domain) {
  return requestVercel('POST', `/v10/projects/${encodeURIComponent(projectIdOrName)}/domains`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: String(domain || '').trim().toLowerCase(),
    }),
  });
}

export async function verifyProjectDomain(projectIdOrName, domain) {
  return requestVercel('POST', `/v9/projects/${encodeURIComponent(projectIdOrName)}/domains/${encodeURIComponent(String(domain || '').trim().toLowerCase())}/verify`);
}

export function parseOrderStatus(order) {
  const status = String(order?.status || '').toLowerCase();
  if (!status) return 'unknown';
  if (status === 'completed') return 'completed';
  if (status === 'failed') return 'failed';
  if (status === 'draft' || status === 'purchasing') return 'pending';
  return status;
}

export function extractPriceUsd(pricePayload) {
  return toNumber(pricePayload?.purchasePrice, null);
}

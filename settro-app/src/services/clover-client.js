import { query } from '../db/pool.js';

const TOKEN_EXPIRY_SKEW_MS = 5 * 60 * 1000; // refresh 5 minutes early
const DEFAULT_TIMEOUT_MS = 25_000;

async function fetchWithTimeout(url, init = {}, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    const e = new Error(isAbort ? `Fetch timed out after ${timeoutMs}ms (${url})` : `Fetch failed (${url}): ${err?.message || 'unknown'}`);
    e.cause = err;
    e.isTimeout = Boolean(isAbort);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

function normalizeCloverEnvironment(value) {
  const raw = String(value || '').toLowerCase().trim();
  if (raw === 'sandbox') return 'sandbox';
  if (raw === 'production') return 'production';
  return null;
}

function getDefaultCloverEnvironment() {
  const env = normalizeCloverEnvironment(process.env.CLOVER_ENVIRONMENT);
  if (env) return env;
  if (process.env.NODE_ENV === 'production') return 'production';
  return 'sandbox';
}

function getCloverEnvironment(config = null) {
  const configEnv = normalizeCloverEnvironment(config?.clover_environment);
  return configEnv || getDefaultCloverEnvironment();
}

function getCloverMarket() {
  const raw = String(process.env.CLOVER_MARKET || 'na').toLowerCase().trim();
  // v1: North America only. Keep the field to allow future expansion.
  return raw || 'na';
}

function getCloverAuthorizeBaseUrl(config = null) {
  const env = getCloverEnvironment(config);
  // NA only.
  return env === 'sandbox' ? 'https://sandbox.dev.clover.com' : 'https://www.clover.com';
}

function getCloverOAuthApiBaseUrl(config = null) {
  const env = getCloverEnvironment(config);
  // NA only.
  return env === 'sandbox' ? 'https://apisandbox.dev.clover.com' : 'https://api.clover.com';
}

function getCloverPlatformApiBaseUrl(config = null) {
  // Same base as OAuth API for v3 platform endpoints.
  return getCloverOAuthApiBaseUrl(config);
}

function getCloverEcomApiBaseUrl(config = null) {
  const env = getCloverEnvironment(config);
  // NA only.
  return env === 'sandbox' ? 'https://scl-sandbox.dev.clover.com' : 'https://scl.clover.com';
}

export async function fetchCloverMerchantProfile(restaurantId, options = {}) {
  const { accessToken, merchantId, config } = await getCloverAuthContext(restaurantId, options);
  const base = getCloverPlatformApiBaseUrl(config);
  const resp = await fetchWithTimeout(
    `${base}/v3/merchants/${encodeURIComponent(merchantId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
    { timeoutMs: 20_000 },
  );

  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(data);
    throw new Error(`Clover merchant profile fetch failed (${resp.status}): ${details}`);
  }

  return data && typeof data === 'object' ? data : null;
}

export function getCloverCheckoutSdkUrl() {
  const env = getDefaultCloverEnvironment();
  return env === 'sandbox'
    ? 'https://checkout.sandbox.dev.clover.com/sdk.js'
    : 'https://checkout.clover.com/sdk.js';
}

function parseExpiresAt(value) {
  if (!value) return null;
  if (typeof value === 'number') {
    // Clover often returns unix seconds. Also tolerate ms.
    const ms = value < 1e12 ? value * 1000 : value;
    const dt = new Date(ms);
    return Number.isFinite(dt.getTime()) ? dt : null;
  }
  const asString = String(value);
  // Numeric strings (seconds).
  if (/^\d+$/.test(asString)) {
    const n = Number(asString);
    if (!Number.isFinite(n)) return null;
    const ms = n < 1e12 ? n * 1000 : n;
    const dt = new Date(ms);
    return Number.isFinite(dt.getTime()) ? dt : null;
  }
  const dt = new Date(asString);
  return Number.isFinite(dt.getTime()) ? dt : null;
}

function isExpiredSoon(expiresAt) {
  const dt = parseExpiresAt(expiresAt);
  if (!dt) return true;
  return dt.getTime() <= (Date.now() + TOKEN_EXPIRY_SKEW_MS);
}

function getCloverEnvValue(name, fallback = null) {
  const value = process.env[name];
  if (value) return value;
  return fallback;
}

function getCloverClientId(config = null) {
  const env = getCloverEnvironment(config);
  if (env === 'sandbox') {
    return getCloverEnvValue('CLOVER_SANDBOX_APP_ID', process.env.CLOVER_APP_ID);
  }
  return getCloverEnvValue('CLOVER_PRODUCTION_APP_ID', process.env.CLOVER_APP_ID);
}

function requireCloverClientId(config = null) {
  const value = getCloverClientId(config);
  if (!value) {
    throw new Error('Missing required env var: CLOVER_APP_ID');
  }
  return value;
}

async function getRestaurantCloverConfig(restaurantId) {
  const result = await query(
    `
      SELECT id, ordering_site_type, ordering_site_config, clover_merchant_id
      FROM restaurants
      WHERE id = $1
      LIMIT 1
    `,
    [restaurantId],
  );
  return result.rows?.[0] || null;
}

function normalizeOptions(options = {}) {
  return {
    requireActiveProvider: options?.requireActiveProvider !== false,
  };
}

async function refreshCloverAccessToken({ refreshToken, config }) {
  const clientId = requireCloverClientId(config);
  const oauthBase = getCloverOAuthApiBaseUrl(config);

  const resp = await fetchWithTimeout(`${oauthBase}/oauth/v2/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      refresh_token: refreshToken,
    }),
  }, { timeoutMs: 20_000 });

  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(data);
    throw new Error(`Clover token refresh failed (${resp.status}): ${details}`);
  }

  return data || {};
}

export async function getCloverRestaurantConfig(restaurantId, options = {}) {
  const normalizedOptions = normalizeOptions(options);
  const restaurant = await getRestaurantCloverConfig(restaurantId);
  if (!restaurant) throw new Error('Restaurant not found');
  if (normalizedOptions.requireActiveProvider && restaurant.ordering_site_type !== 'clover') {
    throw new Error(`Restaurant is not Clover (ordering_site_type=${restaurant.ordering_site_type || 'null'})`);
  }
  return restaurant.ordering_site_config || {};
}

/**
 * Returns a valid Clover access token for the given restaurant, refreshing if needed.
 * Also returns merchantId for convenience.
 */
export async function getCloverAuthContext(restaurantId, options = {}) {
  if (!restaurantId) throw new Error('restaurantId required');
  const normalizedOptions = normalizeOptions(options);

  const restaurant = await getRestaurantCloverConfig(restaurantId);
  if (!restaurant) throw new Error('Restaurant not found');
  if (normalizedOptions.requireActiveProvider && restaurant.ordering_site_type !== 'clover') {
    throw new Error(`Restaurant is not Clover (ordering_site_type=${restaurant.ordering_site_type || 'null'})`);
  }

  const config = restaurant.ordering_site_config || {};
  const accessToken = config.clover_access_token;
  const refreshToken = config.clover_refresh_token;
  const merchantId = restaurant.clover_merchant_id || config.clover_merchant_id;

  if (!merchantId) {
    throw new Error('Clover merchant missing (ordering_site_config.clover_merchant_id)');
  }
  if (!accessToken) {
    throw new Error('Clover access token missing (ordering_site_config.clover_access_token)');
  }

  // Refresh token if needed.
  if (refreshToken && isExpiredSoon(config.clover_token_expires_at)) {
    const tokenResponse = await refreshCloverAccessToken({ refreshToken, config });

    const expiresAtSeconds = tokenResponse?.access_token_expiration || tokenResponse?.accessTokenExpiration || null;
    const refreshExpiresAtSeconds = tokenResponse?.refresh_token_expiration || tokenResponse?.refreshTokenExpiration || null;
    const updated = {
      ...config,
      clover_access_token: tokenResponse.access_token || config.clover_access_token,
      clover_token_expires_at: expiresAtSeconds
        ? new Date(Number(expiresAtSeconds) * 1000).toISOString()
        : config.clover_token_expires_at,
      // Some refresh responses can rotate refresh tokens, but Clover docs typically keep the same.
      clover_refresh_token: tokenResponse.refresh_token || config.clover_refresh_token,
      clover_refresh_token_expires_at: refreshExpiresAtSeconds
        ? new Date(Number(refreshExpiresAtSeconds) * 1000).toISOString()
        : config.clover_refresh_token_expires_at,
    };

    await query(
      `
        UPDATE restaurants
        SET ordering_site_config = $2::jsonb,
            updated_at = NOW()
        WHERE id = $1
      `,
      [restaurantId, JSON.stringify(updated)],
    );

    return {
      accessToken: updated.clover_access_token,
      merchantId,
      config: updated,
    };
  }

  return {
    accessToken,
    merchantId,
    config,
  };
}

export function getCloverBases() {
  return {
    market: getCloverMarket(),
    environment: getDefaultCloverEnvironment(),
    authorizeBaseUrl: getCloverAuthorizeBaseUrl(),
    oauthApiBaseUrl: getCloverOAuthApiBaseUrl(),
    platformApiBaseUrl: getCloverPlatformApiBaseUrl(),
    ecomApiBaseUrl: getCloverEcomApiBaseUrl(),
  };
}

export async function cloverPlatformFetch(restaurantId, path, init = {}, options = {}) {
  const { accessToken, config } = await getCloverAuthContext(restaurantId, options);
  const base = getCloverPlatformApiBaseUrl(config);
  const url = `${base}${path.startsWith('/') ? '' : '/'}${path}`;

  const resp = await fetchWithTimeout(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  }, { timeoutMs: 25_000 });

  return resp;
}

export async function cloverEcomFetch(restaurantId, path, init = {}, options = {}) {
  const { accessToken, merchantId, config } = await getCloverAuthContext(restaurantId, options);
  const base = getCloverEcomApiBaseUrl(config);
  const url = `${base}${path.startsWith('/') ? '' : '/'}${path}`;

  const resp = await fetchWithTimeout(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      // Some eCommerce endpoints require merchant context when using OAuth.
      // Safe to include broadly and simplifies troubleshooting.
      'X-Clover-Merchant-Id': String(merchantId),
      ...(init.headers || {}),
    },
  }, { timeoutMs: 35_000 });

  return resp;
}

export const __cloverClientTest = {
  getDefaultCloverEnvironment,
  getCloverEnvironment,
  getCloverAuthorizeBaseUrl,
  getCloverOAuthApiBaseUrl,
  getCloverPlatformApiBaseUrl,
  getCloverEcomApiBaseUrl,
};

function normalizeOrderTypeName(value) {
  return typeof value === 'string' ? value : '';
}

function pickCloverOrderTypeIds(orderTypes = []) {
  const safe = Array.isArray(orderTypes) ? orderTypes : [];
  const byName = (re) =>
    safe.find((t) => re.test(normalizeOrderTypeName(t?.name).toLowerCase()));

  const pickup =
    byName(/\bpick[- ]?up\b/) ||
    byName(/\btake\s?out\b/) ||
    byName(/\bto[- ]?go\b/) ||
    safe[0] ||
    null;
  const delivery = byName(/\bdelivery\b/) || null;

  return {
    pickupId: pickup?.id ? String(pickup.id) : null,
    deliveryId: delivery?.id ? String(delivery.id) : null,
  };
}

export async function fetchCloverOrderTypes(restaurantId) {
  const { merchantId } = await getCloverAuthContext(restaurantId);
  const resp = await cloverPlatformFetch(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/order_types`,
    { method: 'GET', headers: { Accept: 'application/json' } },
  );

  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    const details =
      data && typeof data === 'object'
        ? JSON.stringify(data).slice(0, 300)
        : String(data || '').slice(0, 300);
    throw new Error(`Clover order_types fetch failed (${resp.status}): ${details}`);
  }

  const elements = Array.isArray(data?.elements) ? data.elements : [];
  return elements
    .map((e) => ({
      id: String(e?.id || ''),
      name: String(e?.label || e?.name || e?.displayName || ''),
    }))
    .filter((e) => e.id);
}

async function createDefaultCloverOrderType(restaurantId) {
  const { merchantId } = await getCloverAuthContext(restaurantId);

  // Docs show these fields as acceptable. We intentionally keep the payload minimal
  // and avoid naming assumptions. A blank-name order type is still usable by id.
  // https://docs.clover.com/dev/docs/creating-custom-orders (Set order type section)
  const payload = {
    // A label is commonly required/expected by Clover UIs and some API validations.
    // This is safe and user-facing only in Clover; Settro treats order types as IDs.
    label: 'Pickup',
    taxable: true,
    isDefault: false,
    filterCategories: false,
    isHidden: false,
    isDeleted: false,
    maxOrderAmount: 10000,
    hoursAvailable: 'ALL',
  };

  const resp = await cloverPlatformFetch(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/order_types`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    },
  );

  const raw = await resp.text().catch(() => '');
  const data = raw
    ? (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      })()
    : null;

  if (!resp.ok) {
    const details =
      data && typeof data === 'object'
        ? JSON.stringify(data).slice(0, 300)
        : String(raw || '').slice(0, 300);
    throw new Error(`Clover order_types create failed (${resp.status}): ${details}`);
  }

  const id = data?.id ? String(data.id) : null;
  if (!id) {
    throw new Error('Clover order_types create returned no id');
  }
  return { id };
}

/**
 * Clover order type IDs are needed for Atomic Order checkout/order creation.
 * Historically we required these at "AI ordering enabled" time, but Clover can
 * return order types without names/labels, so we lazily ensure IDs exist and
 * persist them into ordering_site_config when missing.
 */
export async function ensureCloverOrderTypeIds(restaurantId) {
  const { config } = await getCloverAuthContext(restaurantId);
  const cfg = config && typeof config === 'object' && !Array.isArray(config) ? config : {};

  const existingPickup = cfg.clover_order_type_id_pickup;
  const existingDelivery = cfg.clover_order_type_id_delivery;
  if (typeof existingPickup === 'string' && existingPickup.length > 0) {
    return { pickupId: existingPickup, deliveryId: existingDelivery || null, updated: false };
  }

  let orderTypes = [];
  try {
    orderTypes = await fetchCloverOrderTypes(restaurantId);
  } catch (err) {
    console.warn('[CloverOrderTypes] ensure_fetch_failed', {
      restaurantId,
      message: String(err?.message || err || 'unknown'),
    });
    return { pickupId: null, deliveryId: null, updated: false };
  }

  // Some sandbox merchants have zero order types configured. Atomic Orders requires an orderType id,
  // so we create a default pickup order type to unblock checkout/order creation.
  if (!Array.isArray(orderTypes) || orderTypes.length === 0) {
    console.warn('[CloverOrderTypes] none_returned', { restaurantId });
    try {
      const created = await createDefaultCloverOrderType(restaurantId);
      orderTypes = [{ id: created.id, name: '' }];
      console.info('[CloverOrderTypes] created_default', { restaurantId, orderTypeId: created.id });
    } catch (createErr) {
      console.warn('[CloverOrderTypes] create_default_failed', {
        restaurantId,
        message: String(createErr?.message || createErr || 'unknown'),
      });
      return { pickupId: null, deliveryId: null, updated: false };
    }
  }

  const picked = pickCloverOrderTypeIds(orderTypes);
  if (!picked.pickupId) {
    return { pickupId: null, deliveryId: null, updated: false };
  }

  const updatedConfig = {
    ...cfg,
    clover_order_type_id_pickup: picked.pickupId,
    ...(picked.deliveryId ? { clover_order_type_id_delivery: picked.deliveryId } : {}),
  };

  await query(
    `
      UPDATE restaurants
      SET ordering_site_config = $2::jsonb,
          updated_at = NOW()
      WHERE id = $1
    `,
    [restaurantId, JSON.stringify(updatedConfig)],
  );

  console.info('[CloverOrderTypes] ensured', {
    restaurantId,
    hasPickupId: true,
    hasDeliveryId: Boolean(picked.deliveryId),
    orderTypesCount: orderTypes.length,
  });

  return { pickupId: picked.pickupId, deliveryId: picked.deliveryId || null, updated: true };
}

export default {
  getCloverBases,
  getCloverCheckoutSdkUrl,
  getCloverAuthContext,
  getCloverRestaurantConfig,
  fetchCloverOrderTypes,
  ensureCloverOrderTypeIds,
  cloverPlatformFetch,
  cloverEcomFetch,
};

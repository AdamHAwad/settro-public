import { SquareClient, SquareEnvironment } from 'square';
import { query } from '../db/pool.js';

const TOKEN_EXPIRY_SKEW_MS = 5 * 60 * 1000; // refresh 5 minutes early

function getSquareEnvironment() {
  const raw = String(process.env.SQUARE_ENVIRONMENT || '').toLowerCase().trim();
  if (raw === 'sandbox') return SquareEnvironment.Sandbox;
  if (raw === 'production') return SquareEnvironment.Production;

  // Default: production in prod, sandbox otherwise.
  if (process.env.NODE_ENV === 'production') return SquareEnvironment.Production;
  return SquareEnvironment.Sandbox;
}

function parseExpiresAt(value) {
  if (!value) return null;
  const dt = new Date(String(value));
  return Number.isFinite(dt.getTime()) ? dt : null;
}

function isExpiredSoon(expiresAt) {
  const dt = parseExpiresAt(expiresAt);
  if (!dt) return true;
  return dt.getTime() <= (Date.now() + TOKEN_EXPIRY_SKEW_MS);
}

async function getRestaurantSquareConfig(restaurantId) {
  const result = await query(
    `
      SELECT id, ordering_site_type, ordering_site_config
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

function requireSquareEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export async function getSquareClient(restaurantId, options = {}) {
  if (!restaurantId) throw new Error('restaurantId required');
  const normalizedOptions = normalizeOptions(options);

  const restaurant = await getRestaurantSquareConfig(restaurantId);
  if (!restaurant) throw new Error('Restaurant not found');
  if (normalizedOptions.requireActiveProvider && restaurant.ordering_site_type !== 'square') {
    throw new Error(`Restaurant is not Square (ordering_site_type=${restaurant.ordering_site_type || 'null'})`);
  }

  const config = restaurant.ordering_site_config || {};
  const accessToken = config.square_access_token;
  const refreshToken = config.square_refresh_token;

  if (!accessToken) {
    throw new Error('Square access token missing (ordering_site_config.square_access_token)');
  }

  // Refresh token if needed.
  if (refreshToken && isExpiredSoon(config.square_token_expires_at)) {
    const clientId = requireSquareEnv('SQUARE_APP_ID');
    const clientSecret = requireSquareEnv('SQUARE_APP_SECRET');

    const oauthClient = new SquareClient({
      environment: getSquareEnvironment(),
    });

    const tokenResponse = await oauthClient.oAuth.obtainToken({
      clientId,
      clientSecret,
      refreshToken,
      grantType: 'refresh_token',
    });

    const updated = {
      ...config,
      square_access_token: tokenResponse.accessToken,
      square_refresh_token: tokenResponse.refreshToken || refreshToken,
      square_token_expires_at: tokenResponse.expiresAt || config.square_token_expires_at,
      square_merchant_id: tokenResponse.merchantId || config.square_merchant_id,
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

    return new SquareClient({
      token: tokenResponse.accessToken,
      environment: getSquareEnvironment(),
    });
  }

  return new SquareClient({
    token: accessToken,
    environment: getSquareEnvironment(),
  });
}

export async function getSquareRestaurantConfig(restaurantId, options = {}) {
  const normalizedOptions = normalizeOptions(options);
  const restaurant = await getRestaurantSquareConfig(restaurantId);
  if (!restaurant) throw new Error('Restaurant not found');
  if (normalizedOptions.requireActiveProvider && restaurant.ordering_site_type !== 'square') {
    throw new Error(`Restaurant is not Square (ordering_site_type=${restaurant.ordering_site_type || 'null'})`);
  }
  return restaurant.ordering_site_config || {};
}

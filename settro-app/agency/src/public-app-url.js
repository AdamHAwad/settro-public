const PRODUCTION_APP_BASE_URL = 'https://app.settro.net';
const NON_PRODUCTION_APP_BASE_URL = 'https://devapp.settro.net';
const PRODUCTION_APP_HOST = 'app.settro.net';

export function normalizePublicUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  const withProtocol = trimmed.startsWith('http://') || trimmed.startsWith('https://')
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    const host = String(parsed.hostname || '').toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) {
      return null;
    }
    return withProtocol.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function isNonProductionEnvironment(env = process.env) {
  const railwayEnvironment = String(
    env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_ENVIRONMENT || '',
  ).trim().toLowerCase();
  if (railwayEnvironment) {
    return !['production', 'prod', 'live'].includes(railwayEnvironment);
  }

  const nodeEnvironment = String(env.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnvironment) {
    return nodeEnvironment !== 'production';
  }

  return false;
}

function isProductionAppHost(url) {
  try {
    return new URL(url).hostname.toLowerCase() === PRODUCTION_APP_HOST;
  } catch {
    return false;
  }
}

function defaultPublicAppBaseUrl(env = process.env) {
  return isNonProductionEnvironment(env)
    ? NON_PRODUCTION_APP_BASE_URL
    : PRODUCTION_APP_BASE_URL;
}

export function resolvePublicAppBaseUrlDetailed(env = process.env) {
  const candidateEntries = [
    ['AGENCY_PUBLIC_APP_URL', env.AGENCY_PUBLIC_APP_URL],
    ['NEXT_PUBLIC_APP_URL', env.NEXT_PUBLIC_APP_URL],
    ['WEB_BASE_URL', env.WEB_BASE_URL],
    ['FRONTEND_URL', env.FRONTEND_URL],
    ['RAILWAY_SERVICE__SETTRO_WEB_URL', env.RAILWAY_SERVICE__SETTRO_WEB_URL],
    ['APP_BASE_URL', env.APP_BASE_URL],
  ];

  const fallbackUrl = defaultPublicAppBaseUrl(env);
  const nonProduction = isNonProductionEnvironment(env);

  for (const [source, value] of candidateEntries) {
    const normalized = normalizePublicUrl(value);
    if (!normalized) continue;

    if (nonProduction && isProductionAppHost(normalized)) {
      return {
        url: fallbackUrl,
        source: 'non_production_guard',
        selectedSource: source,
        selectedUrl: normalized,
        fallbackUrl,
        nonProduction,
        overridden: true,
      };
    }

    return {
      url: normalized,
      source,
      selectedSource: source,
      selectedUrl: normalized,
      fallbackUrl,
      nonProduction,
      overridden: false,
    };
  }

  return {
    url: fallbackUrl,
    source: 'default',
    selectedSource: null,
    selectedUrl: null,
    fallbackUrl,
    nonProduction,
    overridden: false,
  };
}

export function resolvePublicAppBaseUrl(env = process.env) {
  return resolvePublicAppBaseUrlDetailed(env).url;
}

export const PUBLIC_APP_BASE_URLS = {
  production: PRODUCTION_APP_BASE_URL,
  nonProduction: NON_PRODUCTION_APP_BASE_URL,
};

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);
const ATLAS_PRIMARY_SEEDANCE_ROUTING = Object.freeze({
  primary: 'atlas_sedeo',
  fallback: 'replicate_seedance',
});
const REPLICATE_PRIMARY_SEEDANCE_ROUTING = Object.freeze({
  primary: 'replicate_seedance',
  fallback: 'atlas_sedeo',
});

let hasWarnedDeprecatedSeedanceProviderRouting = false;

function parseBool(value, defaultValue = false) {
  if (value == null) return defaultValue;
  return TRUE_VALUES.has(String(value).trim().toLowerCase());
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function normalizeProviderName(value, fallback) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized || fallback;
}

function getDeprecatedSeedanceProviderRouting() {
  const hasDeprecatedRoutingEnv = (
    process.env.STUDIO_SEEDANCE_PRIMARY_PROVIDER != null ||
    process.env.STUDIO_SEEDANCE_FALLBACK_PROVIDER != null
  );

  if (!hasDeprecatedRoutingEnv) {
    return null;
  }

  return {
    primary: normalizeProviderName(process.env.STUDIO_SEEDANCE_PRIMARY_PROVIDER, 'replicate_seedance'),
    fallback: normalizeProviderName(process.env.STUDIO_SEEDANCE_FALLBACK_PROVIDER, 'atlas_sedeo'),
  };
}

function warnDeprecatedSeedanceProviderRoutingOnce() {
  if (!getDeprecatedSeedanceProviderRouting() || hasWarnedDeprecatedSeedanceProviderRouting) {
    return;
  }

  hasWarnedDeprecatedSeedanceProviderRouting = true;
  console.warn(
    '[Studio] STUDIO_SEEDANCE_PRIMARY_PROVIDER and STUDIO_SEEDANCE_FALLBACK_PROVIDER are deprecated and ignored; use STUDIO_SEEDANCE_USE_ATLAS_PRIMARY instead.'
  );
}

export function isStudioEnabled() {
  return parseBool(process.env.STUDIO_ENABLED, true);
}

export function isStudioPromptV3Enabled() {
  return parseBool(process.env.STUDIO_PROMPT_V3_ENABLED, true);
}

export function getStudioWeeklyCaps() {
  return {
    minimal: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_MINIMAL, 1),
    growth: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_GROWTH, 2),
    scale: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_SCALE, 3),
  };
}

export function normalizePlanForStudio(plan) {
  const normalized = String(plan || '').trim().toLowerCase();
  if (normalized === 'minimum') return 'growth';
  if (normalized === 'minimal' || normalized === 'growth' || normalized === 'scale') {
    return normalized;
  }
  return 'minimal';
}

export function getWeeklyCapForPlan(plan) {
  const caps = getStudioWeeklyCaps();
  const normalized = normalizePlanForStudio(plan);
  return caps[normalized] ?? caps.minimal;
}

export function getStudioModelAliases() {
  return {
    primary: process.env.STUDIO_PRIMARY_MODEL_ALIAS || 'seedance_latest',
    fallback: process.env.STUDIO_FALLBACK_MODEL_ALIAS || 'seedance_latest',
  };
}

export function getStudioSeedanceProviderRouting() {
  const hasExplicitAtlasPrimaryToggle = process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY != null;
  const deprecatedRouting = getDeprecatedSeedanceProviderRouting();

  if (!hasExplicitAtlasPrimaryToggle && deprecatedRouting) {
    return deprecatedRouting;
  }

  if (hasExplicitAtlasPrimaryToggle && deprecatedRouting) {
    warnDeprecatedSeedanceProviderRoutingOnce();
  }

  return parseBool(process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY, true)
    ? { ...ATLAS_PRIMARY_SEEDANCE_ROUTING }
    : { ...REPLICATE_PRIMARY_SEEDANCE_ROUTING };
}

export function getStudioReplicateSeedanceConfig() {
  return {
    apiToken: String(
      process.env.STUDIO_REPLICATE_API_TOKEN ||
      process.env.REPLICATE_API_TOKEN ||
      ''
    ).trim(),
    version: String(process.env.STUDIO_REPLICATE_SEEDANCE_VERSION || '').trim(),
    waitSeconds: parsePositiveInt(process.env.STUDIO_REPLICATE_WAIT_SECONDS, 10),
    cancelAfter: String(process.env.STUDIO_REPLICATE_CANCEL_AFTER || '5m').trim(),
    hedgeAfterMs: parsePositiveInt(process.env.STUDIO_REPLICATE_HEDGE_AFTER_MS, 150000),
    createRetries: parsePositiveInt(process.env.STUDIO_REPLICATE_CREATE_RETRIES, 1),
  };
}

export function getStudioAssetRetentionDays() {
  return parsePositiveInt(process.env.STUDIO_ASSET_RETENTION_DAYS, 90);
}

export const __studioConfigTest = {
  resetWarnings() {
    hasWarnedDeprecatedSeedanceProviderRouting = false;
  },
};

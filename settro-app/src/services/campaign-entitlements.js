const CAMPAIGN_CHANNELS = ['sms', 'facebook', 'instagram'];
const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

function parseBooleanEnv(value, fallback) {
  if (value == null) return fallback;
  return TRUE_VALUES.has(String(value).trim().toLowerCase());
}

export function normalizeCampaignPlan(plan) {
  const normalized = String(plan || '').trim().toLowerCase();
  if (normalized === 'scale') return 'scale';
  if (normalized === 'growth' || normalized === 'minimum') return 'growth';
  return 'minimal';
}

export function getCampaignRuntimeFlags() {
  return {
    allPlansEnabled: parseBooleanEnv(process.env.CAMPAIGNS_ALL_PLANS_ENABLED, true),
    socialEnabled: parseBooleanEnv(process.env.CAMPAIGNS_SOCIAL_ENABLED, true),
    smsScaleOnlyEnforced: parseBooleanEnv(
      process.env.CAMPAIGNS_SMS_SCALE_ONLY_ENFORCED,
      true,
    ),
    offerModeEnabled: parseBooleanEnv(process.env.CAMPAIGNS_OFFER_MODE_ENABLED, true),
  };
}

export function getCampaignRuntimeEntitlements(plan) {
  const flags = getCampaignRuntimeFlags();
  const normalizedPlan = normalizeCampaignPlan(plan);

  const moduleAccess = flags.allPlansEnabled || normalizedPlan === 'scale';
  const smsAllowed = moduleAccess
    ? (flags.smsScaleOnlyEnforced ? normalizedPlan === 'scale' : true)
    : false;

  const allowedChannels = [];
  if (moduleAccess) {
    if (flags.socialEnabled) {
      allowedChannels.push('facebook', 'instagram');
    }
    if (smsAllowed) {
      allowedChannels.push('sms');
    }
  }

  const uniqueAllowed = [...new Set(allowedChannels)];
  const lockedChannels = CAMPAIGN_CHANNELS.filter((channel) => !uniqueAllowed.includes(channel));

  return {
    plan: normalizedPlan,
    moduleAccess,
    smsAllowed,
    allowedChannels: uniqueAllowed,
    lockedChannels,
    flags,
  };
}

export function normalizeRuntimeCampaignChannels(value) {
  if (Array.isArray(value)) {
    const channels = value
      .map((channel) => String(channel || '').trim().toLowerCase())
      .filter((channel) => CAMPAIGN_CHANNELS.includes(channel));
    return channels.length > 0 ? [...new Set(channels)] : ['sms'];
  }

  if (typeof value === 'string' && value.startsWith('{') && value.endsWith('}')) {
    const channels = value
      .slice(1, -1)
      .split(',')
      .map((channel) => String(channel || '').trim().toLowerCase())
      .filter((channel) => CAMPAIGN_CHANNELS.includes(channel));
    return channels.length > 0 ? [...new Set(channels)] : ['sms'];
  }

  return ['sms'];
}

export default {
  normalizeCampaignPlan,
  getCampaignRuntimeFlags,
  getCampaignRuntimeEntitlements,
  normalizeRuntimeCampaignChannels,
};

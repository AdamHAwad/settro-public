import crypto from 'crypto';

export const A2P_INTENTS = {
  TRANSACTIONAL: 'transactional',
  MARKETING: 'marketing',
};

export const A2P_KEYWORDS = {
  opt_out_keywords: ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT'],
  help_keywords: ['HELP'],
  opt_in_keywords: ['START', 'YES'],
};

function safeString(value) {
  return String(value || '').trim();
}

function normalizeUrl(value) {
  const raw = safeString(value);
  if (!raw) return null;
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.replace(/\/+$/, '');
  }
  return `https://${raw}`.replace(/\/+$/, '');
}

function stableSort(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => stableSort(entry));
  }
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = stableSort(value[key]);
        return acc;
      }, {});
  }
  return value;
}

function stableStringify(value) {
  return JSON.stringify(stableSort(value));
}

export function hashComplianceSnapshot(snapshot) {
  return crypto
    .createHash('sha256')
    .update(stableStringify(snapshot || {}), 'utf8')
    .digest('hex');
}

export function deriveBrandType(restaurant = {}) {
  const businessType = safeString(restaurant.business_type).toLowerCase();
  if (businessType === 'sole_proprietorship') return 'SOLE_PROPRIETOR';
  return 'STANDARD';
}

function buildCadenceLanguage(marketingEnabled) {
  if (marketingEnabled) {
    return 'Order and service alerts are sent as needed. Promotional messages are occasional and typically no more than a few per month.';
  }
  return 'Order and service alerts are sent as needed based on your activity with us.';
}

export function buildComplianceSnapshot(
  restaurant = {},
  {
    websiteUrl = null,
    privacyPolicyUrl = null,
    termsUrl = null,
    menuUrl = null,
    marketingEnabled = false,
    contactEmail = null,
    phoneNumber = null,
    source = 'website_generation',
    version = 'v2',
  } = {},
) {
  const businessName =
    safeString(restaurant.dba_name)
    || safeString(restaurant.legal_business_name)
    || safeString(restaurant.name)
    || 'The restaurant';

  const normalizedWebsite = normalizeUrl(websiteUrl);
  const normalizedPrivacy = normalizeUrl(privacyPolicyUrl || (normalizedWebsite ? `${normalizedWebsite}/privacy` : null));
  const normalizedTerms = normalizeUrl(termsUrl || (normalizedWebsite ? `${normalizedWebsite}/terms` : null));
  const normalizedMenu = normalizeUrl(menuUrl || null);

  const cadenceLanguage = buildCadenceLanguage(Boolean(marketingEnabled));
  const transactionalConsentText =
    `I agree to receive recurring transactional SMS from ${businessName} for order confirmations, pickup/delivery updates, and customer support. Msg & data rates may apply. Msg frequency varies. Reply HELP for help and STOP to opt out.`;
  const marketingConsentText =
    `I agree to receive recurring marketing SMS from ${businessName} about offers and promotions. Msg & data rates may apply. Msg frequency varies. Reply HELP for help and STOP to opt out.`;

  const optInMessage = `${businessName}: You're subscribed for order and service text updates. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`;
  const optOutMessage = `${businessName}: You are unsubscribed and will no longer receive messages. Reply START to resubscribe.`;
  const helpMessage = `${businessName}: For help, reply with your question, email ${safeString(contactEmail) || 'support@settro.net'}, or call ${safeString(phoneNumber) || '[SUPPORT_PHONE]'}. Reply STOP to opt out.`;

  const snapshot = {
    version,
    source,
    generated_at: new Date().toISOString(),
    business_name: businessName,
    website_url: normalizedWebsite,
    privacy_policy_url: normalizedPrivacy,
    terms_url: normalizedTerms,
    menu_url: normalizedMenu,
    cadence_language: cadenceLanguage,
    contact_email: safeString(contactEmail) || null,
    support_phone: safeString(phoneNumber) || null,
    consent: {
      transactional: transactionalConsentText,
      marketing: marketingConsentText,
      source,
    },
    messaging: {
      opt_in_message: optInMessage,
      opt_out_message: optOutMessage,
      help_message: helpMessage,
      ...A2P_KEYWORDS,
    },
    marketing_enabled: Boolean(marketingEnabled),
  };
  const hashInput = { ...snapshot };
  delete hashInput.generated_at;

  return {
    ...snapshot,
    hash: hashComplianceSnapshot(hashInput),
  };
}

export function parseComplianceSnapshot(value) {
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

export function resolveMarketingEnabled(restaurant = {}) {
  if (typeof restaurant.a2p_marketing_enabled === 'boolean') {
    return restaurant.a2p_marketing_enabled;
  }
  return false;
}

export function buildCampaignProfiles(restaurant = {}, snapshot = null) {
  const businessName =
    safeString(restaurant.dba_name)
    || safeString(restaurant.legal_business_name)
    || safeString(restaurant.name)
    || 'The restaurant';
  const safeSnapshot = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const messaging = safeSnapshot.messaging && typeof safeSnapshot.messaging === 'object'
    ? safeSnapshot.messaging
    : A2P_KEYWORDS;
  const websiteUrl = normalizeUrl(safeSnapshot.website_url) || null;
  const menuUrl = normalizeUrl(safeSnapshot.menu_url) || websiteUrl;

  const transactionalProfile = {
    intent: A2P_INTENTS.TRANSACTIONAL,
    usecase: 'CUSTOMER_CARE',
    website: websiteUrl,
    description: `${businessName} sends customer care SMS for order confirmations, delivery or pickup updates, and service support requested by customers.`,
    message_flow: `Customers opt in through ${menuUrl || '[WEBSITE_URL]'} using explicit SMS consent for service-related updates. Reply STOP to opt out and HELP for support.`,
    message_samples: [
      `${businessName}: Your order [ORDER_ID] is confirmed for [TIME]. Reply STOP to opt out.`,
      `${businessName}: Update for [ORDER_ID] - your order is ready for pickup. Reply HELP for help, STOP to opt out.`,
    ],
    has_embedded_links: true,
    has_embedded_phone: true,
    opt_in_message: safeString(messaging.opt_in_message) || `${businessName}: You're subscribed for order and service updates. Reply HELP for help, STOP to opt out.`,
    opt_out_message: safeString(messaging.opt_out_message) || `${businessName}: You are unsubscribed and will no longer receive messages.`,
    help_message: safeString(messaging.help_message) || `${businessName}: Reply with your question for support. Reply STOP to opt out.`,
    opt_in_keywords: Array.isArray(messaging.opt_in_keywords) ? messaging.opt_in_keywords : A2P_KEYWORDS.opt_in_keywords,
    opt_out_keywords: Array.isArray(messaging.opt_out_keywords) ? messaging.opt_out_keywords : A2P_KEYWORDS.opt_out_keywords,
    help_keywords: Array.isArray(messaging.help_keywords) ? messaging.help_keywords : A2P_KEYWORDS.help_keywords,
  };

  const profiles = [transactionalProfile];

  if (resolveMarketingEnabled(restaurant)) {
    profiles.push({
      intent: A2P_INTENTS.MARKETING,
      usecase: 'MARKETING',
      website: websiteUrl,
      description: `${businessName} sends promotional SMS offers and campaigns only to customers who explicitly opt in to marketing texts.`,
      message_flow: `Customers provide separate marketing SMS consent through ${websiteUrl || '[WEBSITE_URL]'} before receiving promotions. Reply STOP to opt out and HELP for support.`,
      message_samples: [
        `${businessName}: Save 15% on your next order this week. Reply STOP to opt out.`,
        `${businessName}: Promo alert - free dessert with entree tonight. Reply HELP for help, STOP to opt out.`,
      ],
      has_embedded_links: true,
      has_embedded_phone: true,
      opt_in_message: `${businessName}: You're subscribed to promotional texts. Msg frequency varies. Reply HELP for help, STOP to opt out.`,
      opt_out_message: safeString(messaging.opt_out_message) || `${businessName}: You are unsubscribed and will no longer receive messages.`,
      help_message: safeString(messaging.help_message) || `${businessName}: Reply with your question for support. Reply STOP to opt out.`,
      opt_in_keywords: Array.isArray(messaging.opt_in_keywords) ? messaging.opt_in_keywords : A2P_KEYWORDS.opt_in_keywords,
      opt_out_keywords: Array.isArray(messaging.opt_out_keywords) ? messaging.opt_out_keywords : A2P_KEYWORDS.opt_out_keywords,
      help_keywords: Array.isArray(messaging.help_keywords) ? messaging.help_keywords : A2P_KEYWORDS.help_keywords,
    });
  }

  return profiles;
}

export function missingA2PFields(restaurant = {}, snapshot = null, options = {}) {
  const required = [
    'legal_business_name',
    'business_type',
    'company_type',
    'rep_first_name',
    'rep_last_name',
    'rep_email',
    'rep_phone',
    'rep_job_title',
    'rep_job_position',
    'street_address',
    'city',
    'state',
    'zip_code',
  ];

  const missing = [];
  for (const key of required) {
    if (!safeString(restaurant[key])) {
      missing.push(key);
    }
  }

  const brandType = options.brandType || deriveBrandType(restaurant);
  if (brandType !== 'SOLE_PROPRIETOR' && !safeString(restaurant.ein)) {
    missing.push('ein');
  }

  const safeSnapshot = snapshot && typeof snapshot === 'object' ? snapshot : {};
  if (!safeString(safeSnapshot.privacy_policy_url)) {
    missing.push('compliance_snapshot.privacy_policy_url');
  }
  if (!safeString(safeSnapshot.terms_url)) {
    missing.push('compliance_snapshot.terms_url');
  }
  if (!safeString(safeSnapshot?.consent?.transactional)) {
    missing.push('compliance_snapshot.consent.transactional');
  }

  return missing;
}

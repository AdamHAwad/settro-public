import { query, withTransaction } from './db.js';
import logger, { getLogLevel, newCorrelationId } from './logger.js';
import { canEncrypt, decryptString, encryptString } from './crypto.js';
import {
  addProjectDomain,
  buySingleDomain,
  extractPriceUsd,
  getBulkDomainAvailability,
  getContactInfoSchema,
  getDomainOrder,
  getDomainPrice,
  parseOrderStatus,
  verifyProjectDomain,
} from './vercel-client.js';
import {
  chooseBestDomainCandidate,
  generateDomainCandidates,
  parseSupportedTlds,
} from './domain-selector.js';
import {
  deployRestaurantWebsiteToVercel,
  ensureProjectForRestaurant,
} from './vercel-deployer.js';
import {
  addPhoneNumberToMessagingService,
  createCustomerProfile,
  createCustomerProfileEntityAssignment,
  createCustomerProfileEvaluation,
  createEndUser,
  createBrandRegistration,
  createEventStreamSink,
  createEventStreamSubscription,
  createMessagingService,
  createSubaccount,
  createTrustProduct,
  createTrustProductEntityAssignment,
  createTrustProductEvaluation,
  createUsa2pCampaign,
  fetchCustomerProfile,
  fetchBrandRegistration,
  fetchTrustProduct,
  fetchUsa2pCampaign,
  listAvailableLocalNumbers,
  listEndUserTypes,
  listPolicies,
  purchaseIncomingPhoneNumber,
} from './twilio-client.js';
import { generateA2PWebsite } from './website-generator.js';
import {
  buildCampaignProfiles as buildCampaignProfilesV2,
  buildComplianceSnapshot,
  deriveBrandType,
  missingA2PFields as missingA2PFieldsV2,
  parseComplianceSnapshot,
  resolveMarketingEnabled,
} from './a2p-compliance.js';
import {
  normalizeUsForwardNumber,
  parseAreaCode,
  rankPhoneNumberCandidates,
} from './phone-number-selection.js';
import { resolvePublicAppBaseUrlDetailed } from './public-app-url.js';

const A2P_EVENT_TYPES = [
  'com.twilio.messaging.compliance.campaign-registration.campaign-approved',
  'com.twilio.messaging.compliance.campaign-registration.campaign-failure',
  'com.twilio.messaging.compliance.number-registration.successful',
  'com.twilio.messaging.compliance.number-registration.failed',
  'com.twilio.messaging.compliance.number-registration.pending',
];

const MAX_ATTEMPTS = Number(process.env.AGENCY_OUTBOX_MAX_ATTEMPTS || 8);
const WORKFLOW_KEY_SETUP = 'restaurant.agency.setup';
const MAX_APPROVAL_RECONCILE_BATCH = Number(process.env.AGENCY_APPROVAL_RECONCILE_BATCH || 50);
const PROFILE_POLICY_ENV = process.env.TWILIO_TRUST_POLICY_SID_CUSTOMER_PROFILE || null;
const A2P_POLICY_ENV = process.env.TWILIO_TRUST_POLICY_SID_A2P || null;
const BACKFILL_ENABLED = String(process.env.AGENCY_BACKFILL_ENABLED || 'false') === 'true';
const DB_EVENT_LOGGING_ENABLED = String(process.env.AGENCY_DB_EVENT_LOGGING_ENABLED || 'true') === 'true';
const AUTO_PURCHASE_DOMAIN = String(process.env.AUTO_PURCHASE_DOMAIN || 'false') === 'true';
const STALE_PROCESSING_MINUTES = Math.max(
  15,
  Number.isFinite(Number(process.env.AGENCY_OUTBOX_STALE_PROCESSING_MINUTES))
    ? Number(process.env.AGENCY_OUTBOX_STALE_PROCESSING_MINUTES)
    : 30,
);
const DOMAIN_MAX_PRICE_USD = Number.isFinite(Number(process.env.AGENCY_DOMAIN_MAX_PRICE_USD))
  ? Number(process.env.AGENCY_DOMAIN_MAX_PRICE_USD)
  : 12;
const DOMAIN_YEARS = Number.isFinite(Number(process.env.AGENCY_DOMAIN_YEARS))
  ? Number(process.env.AGENCY_DOMAIN_YEARS)
  : 1;
const DOMAIN_AI_RANK_ENABLED = String(process.env.AGENCY_DOMAIN_AI_RANK_ENABLED || 'true') === 'true';
const COMPLIANCE_V2_ENABLED = String(process.env.AGENCY_A2P_COMPLIANCE_V2_ENABLED || 'false') === 'true';

let workflowEventsTableDisabled = false;
let workflowEventsMissingTableLogged = false;
let workflowPublicAppBaseLogged = false;

function sanitizeEventMeta(meta = {}) {
  try {
    const serialized = JSON.parse(JSON.stringify(meta || {}));
    if (serialized && typeof serialized === 'object') {
      if (typeof serialized.error === 'string' && serialized.error.length > 2000) {
        serialized.error = `${serialized.error.slice(0, 1990)}...[truncated]`;
      }
    }
    return serialized;
  } catch {
    return { serialization_error: true };
  }
}

function extractEventMessage(meta = {}) {
  if (typeof meta?.message === 'string' && meta.message.trim()) {
    return meta.message.trim().slice(0, 500);
  }
  if (typeof meta?.error === 'string' && meta.error.trim()) {
    return meta.error.trim().slice(0, 500);
  }
  if (typeof meta?.error?.message === 'string' && meta.error.message.trim()) {
    return meta.error.message.trim().slice(0, 500);
  }
  return null;
}

function persistWorkflowEvent(level, event, meta = {}) {
  if (!DB_EVENT_LOGGING_ENABLED || workflowEventsTableDisabled) return;

  const row = {
    level,
    event,
    restaurant_id: meta?.restaurant_id || null,
    workflow_run_id: meta?.workflow_run_id || null,
    outbox_id: meta?.outbox_id || null,
    correlation_id: meta?.correlation_id || null,
    message: extractEventMessage(meta),
    meta: sanitizeEventMeta(meta),
  };

  void query(
    `INSERT INTO agency_workflow_events (
      level,
      event,
      restaurant_id,
      workflow_run_id,
      outbox_id,
      correlation_id,
      message,
      meta
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
    [
      row.level,
      row.event,
      row.restaurant_id,
      row.workflow_run_id,
      row.outbox_id,
      row.correlation_id,
      row.message,
      JSON.stringify(row.meta || {}),
    ],
  ).catch((error) => {
    if (error?.code === '42P01') {
      workflowEventsTableDisabled = true;
      if (!workflowEventsMissingTableLogged) {
        workflowEventsMissingTableLogged = true;
        logger.warn('agency_workflow_event_persist_disabled', {
          reason: 'agency_workflow_events table missing',
          error: error?.message || 'table_missing',
        });
      }
      return;
    }

    logger.warn('agency_workflow_event_persist_failed', {
      event,
      level,
      restaurant_id: row.restaurant_id,
      workflow_run_id: row.workflow_run_id,
      error: error?.message || 'event_persist_failed',
    });
  });
}

function emitWorkflowEvent(event, data = {}) {
  persistWorkflowEvent('event', event, data);
  logger.info('agency_workflow_event', {
    scope: 'agency_workflow',
    workflow_event: event,
    ...data,
  });
}

function withContext(context, extra = {}) {
  return {
    ...context,
    ...extra,
  };
}

function emitDebug(event, data = {}) {
  persistWorkflowEvent('debug', event, data);
  logger.debug('agency_workflow_debug', {
    scope: 'agency_workflow',
    workflow_event: event,
    ...data,
  });
}

function emitInfo(event, data = {}) {
  persistWorkflowEvent('info', event, data);
  const entry = {
    scope: 'agency_workflow',
    workflow_event: event,
    ...data,
  };
  const minLevel = getLogLevel();
  if (minLevel === 'error' || minLevel === 'warn') {
    logger.warn('agency_workflow_info', entry);
    return;
  }
  logger.info('agency_workflow_info', entry);
}

function emitWarn(event, data = {}) {
  persistWorkflowEvent('warn', event, data);
  logger.warn('agency_workflow_warn', {
    scope: 'agency_workflow',
    workflow_event: event,
    ...data,
  });
}

function emitError(event, error, data = {}) {
  persistWorkflowEvent('error', event, {
    ...data,
    error: {
      message: error?.message || 'unknown_error',
      name: error?.name,
      status: error?.status,
    },
  });
  logger.error('agency_workflow_error', {
    scope: 'agency_workflow',
    workflow_event: event,
    error: {
      message: error?.message || 'unknown_error',
      name: error?.name,
      status: error?.status,
    },
    ...data,
  });
}

export async function getOutboxHealthSnapshot() {
  const result = await query(
    `SELECT status, COUNT(*)::int AS count
       FROM agency_outbox
      GROUP BY status`,
  );

  const counts = {
    pending: 0,
    processing: 0,
    failed: 0,
    dead_letter: 0,
    completed: 0,
    total: 0,
  };

  for (const row of result.rows || []) {
    const status = String(row.status || '').toLowerCase();
    counts[status] = Number(row.count || 0);
    counts.total += Number(row.count || 0);
  }

  emitDebug('outbox_health_snapshot', counts);

  return counts;
}

function parentTwilioCreds() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error('Missing parent Twilio credentials');
  }
  return { accountSid, authToken };
}

function buildBaseLogMeta(restaurantId, workflowRunId, outboxId, correlationId, extra = {}) {
  return {
    restaurant_id: restaurantId || null,
    workflow_run_id: workflowRunId || null,
    outbox_id: outboxId || null,
    correlation_id: correlationId || null,
    ...extra,
  };
}

function buildOutboxContext(item = {}) {
  return {
    outbox_id: item.id || null,
    restaurant_id: item.restaurant_id || null,
    correlation_id: item?.payload?.correlation_id || null,
    event_type: item.event_type || null,
    attempt_count: item.attempt_count || 0,
  };
}

function emitStepTiming(event, context = {}, startedAt, extra = {}) {
  emitDebug('workflow_step_timing', {
    ...context,
    workflow_event: event,
    duration_ms: Math.max(0, Date.now() - startedAt),
    ...extra,
  });
}

function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

function requireString(value, label) {
  if (!value || !String(value).trim()) {
    throw new Error(`${label} is required`);
  }
  return String(value).trim();
}

function isGrowthOrScale(restaurant) {
  const plan = String(restaurant.subscription_plan || '').toLowerCase();
  return plan === 'growth' || plan === 'scale';
}

function normalizedStatus(value) {
  return String(value || '').trim().toUpperCase();
}

function policyFriendlyName(policy) {
  return String(policy?.friendly_name || policy?.friendlyName || '').toLowerCase();
}

function isTwilioConflict(error) {
  return Number(error?.status) === 409;
}

function isTwilioNotFound(error) {
  return Number(error?.status) === 404;
}

function hasManualExistingConfig(restaurant) {
  return Boolean(
    restaurant.twilio_number &&
      (restaurant.twilio_campaign_sid || restaurant.twilio_brand_sid || restaurant.twilio_messaging_service_sid) &&
      !restaurant.twilio_subaccount_sid,
  );
}

function missingA2PFieldsLegacy(restaurant) {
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
    if (!restaurant[key] || !String(restaurant[key]).trim()) {
      missing.push(key);
    }
  }

  return missing;
}

function normalizeDomainStatus(value) {
  return String(value || 'not_started').toLowerCase();
}

function normalizeUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed.replace(/\/+$/, '');
  }
  return `https://${trimmed}`.replace(/\/+$/, '');
}

function resolvePublicAppBaseUrl() {
  const resolution = resolvePublicAppBaseUrlDetailed(process.env);
  if (!workflowPublicAppBaseLogged || resolution.overridden || resolution.source === 'default') {
    const logContext = {
      resolved_url: resolution.url,
      resolution_source: resolution.source,
      selected_source: resolution.selectedSource,
      selected_url: resolution.selectedUrl,
      fallback_url: resolution.fallbackUrl,
      non_production: resolution.nonProduction,
      overridden: resolution.overridden,
    };
    if (resolution.overridden) {
      logger.warn('workflow_public_app_base_url_guarded', logContext);
    } else {
      logger.debug('workflow_public_app_base_url_resolved', logContext);
    }
    workflowPublicAppBaseLogged = true;
  }
  return resolution.url;
}

function buildDomainFromProposal(restaurant) {
  if (!restaurant?.proposed_domain) return null;
  return String(restaurant.proposed_domain).trim().toLowerCase();
}

function isOwnedVerifiedDomain(restaurant) {
  const customDomain = normalizeUrl(restaurant?.custom_domain);
  if (!customDomain) return false;
  const status = normalizeDomainStatus(restaurant?.domain_purchase_status);
  if (status === 'ready_for_a2p') return true;
  return Boolean(restaurant?.vercel_domain_verified);
}

function buildSandboxDomainUrl(restaurant) {
  const proposed = buildDomainFromProposal(restaurant);
  if (proposed) return `https://${proposed}`;
  return null;
}

function buildLiveA2PWebsiteUrl(restaurant) {
  if (!isOwnedVerifiedDomain(restaurant)) return null;
  return normalizeUrl(restaurant?.custom_domain);
}

function buildSubmissionWebsiteUrl(restaurant, { live = false } = {}) {
  if (live) {
    return buildLiveA2PWebsiteUrl(restaurant);
  }

  const sandboxProposed = buildSandboxDomainUrl(restaurant);
  if (!AUTO_PURCHASE_DOMAIN && sandboxProposed) {
    return sandboxProposed;
  }

  const customDomain = normalizeUrl(restaurant?.custom_domain);
  if (customDomain) return customDomain;
  return null;
}

function getDomainStatusMessage(restaurant) {
  const liveUrl = buildLiveA2PWebsiteUrl(restaurant);
  if (liveUrl) {
    return null;
  }
  const proposed = buildDomainFromProposal(restaurant);
  if (proposed && !AUTO_PURCHASE_DOMAIN) {
    return 'Live A2P submission blocked: AUTO_PURCHASE_DOMAIN=false. Proposed domain is available for sandbox preview only.';
  }
  return 'Live A2P submission blocked: an owned and verified custom domain is required before auto-submit.';
}

function buildCampaignPayloadLegacy(restaurant) {
  const displayName = String(restaurant.dba_name || restaurant.legal_business_name || restaurant.name || 'the restaurant');
  const publicAppBase = resolvePublicAppBaseUrl();
  const website =
    buildSubmissionWebsiteUrl(restaurant, { live: false }) ||
    `${publicAppBase}/r/${restaurant.website_slug}`;
  const menuWebsite = `${publicAppBase}/m/${restaurant.website_slug}`;

  const description =
    `${displayName} sends transactional and promotional SMS for order updates, pickup timing, service notifications, and occasional offers to customers who consented during checkout or account enrollment.`;

  const messageFlow =
    `Customers opt in by placing an order through ${menuWebsite} and explicitly consenting to SMS updates. Customers can also opt in during account/profile enrollment linked from ${website}. Reply STOP to opt out and HELP for support.`;

  const messageSamples = [
    `${displayName}: Your order [ORDER_ID] is confirmed for [TIME]. Reply STOP to opt out.`,
    `${displayName}: Pickup reminder for [ORDER_ID]. Questions? Reply HELP or call [SUPPORT_PHONE].`,
  ];

  return {
    description,
    message_flow: messageFlow,
    message_samples: messageSamples,
    us_app_to_person_usecase: 'MIXED',
    has_embedded_links: true,
    has_embedded_phone: true,
    opt_in_message: `${displayName}: You are subscribed to order and service text updates. Reply HELP for help, STOP to opt out.`,
    opt_out_message: `${displayName}: You have been unsubscribed and will no longer receive text messages from this number.`,
    help_message: `${displayName}: For support, reply with your order number or contact us via our website. Reply STOP to opt out.`,
    opt_in_keywords: ['START'],
    opt_out_keywords: ['STOP'],
    help_keywords: ['HELP'],
  };
}

function getComplianceSnapshotForRestaurant(restaurant, websiteUrl = null) {
  const existing = parseComplianceSnapshot(restaurant?.a2p_compliance_snapshot);
  if (existing && typeof existing === 'object') {
    return existing;
  }

  const fallbackWebsite =
    normalizeUrl(websiteUrl)
    || buildSubmissionWebsiteUrl(restaurant, { live: false })
    || buildPublicWebsiteUrl(restaurant);

  return buildComplianceSnapshot(restaurant, {
    websiteUrl: fallbackWebsite,
    privacyPolicyUrl: fallbackWebsite ? `${fallbackWebsite}/privacy` : null,
    termsUrl: fallbackWebsite ? `${fallbackWebsite}/terms` : null,
    menuUrl: restaurant?.website_slug ? `${resolvePublicAppBaseUrl()}/m/${restaurant.website_slug}` : null,
    marketingEnabled: resolveMarketingEnabled(restaurant),
    contactEmail: restaurant?.rep_email || null,
    phoneNumber: restaurant?.twilio_number || restaurant?.website_contact_phone || restaurant?.rep_phone || null,
    source: 'workflow_fallback',
    version: 'v2',
  });
}

function buildCampaignProfiles(restaurant, { live = false } = {}) {
  const websiteUrl =
    buildSubmissionWebsiteUrl(restaurant, { live })
    || buildPublicWebsiteUrl(restaurant);
  if (!COMPLIANCE_V2_ENABLED) {
    const legacyPayload = {
      ...buildCampaignPayloadLegacy(restaurant),
      website: websiteUrl,
      intent: 'transactional',
      usecase: 'MIXED',
      us_app_to_person_usecase: 'MIXED',
    };
    return {
      profiles: [legacyPayload],
      snapshot: null,
      websiteUrl,
    };
  }
  const snapshot = getComplianceSnapshotForRestaurant(restaurant, websiteUrl);
  const profiles = buildCampaignProfilesV2(restaurant, snapshot).map((profile) => ({
    ...profile,
    website: profile.website || websiteUrl || null,
    us_app_to_person_usecase: profile.usecase,
  }));
  return {
    profiles,
    snapshot,
    websiteUrl,
  };
}

function buildCampaignPayload(restaurant) {
  if (!COMPLIANCE_V2_ENABLED) {
    return buildCampaignPayloadLegacy(restaurant);
  }
  const { profiles } = buildCampaignProfiles(restaurant, { live: false });
  return profiles[0] || null;
}

function missingA2PFields(restaurant, options = {}) {
  if (!COMPLIANCE_V2_ENABLED) {
    return missingA2PFieldsLegacy(restaurant);
  }
  const forSubmission = Boolean(options?.forSubmission);
  const { snapshot } = buildCampaignProfiles(restaurant, { live: false });
  const missing = missingA2PFieldsV2(restaurant, snapshot, {
    brandType: deriveBrandType(restaurant),
  });
  if (!forSubmission) {
    return missing.filter((field) => !String(field).startsWith('compliance_snapshot.'));
  }
  return missing;
}

function validateSandboxCampaignPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return ['campaign_payload_missing'];
  }

  const description = String(payload.description || '');
  if (description.length < 40 || description.length > 4096) {
    errors.push('description_length_out_of_range');
  }

  const messageFlow = String(payload.message_flow || '');
  if (messageFlow.length < 40 || messageFlow.length > 2048) {
    errors.push('message_flow_length_out_of_range');
  }

  const messageSamples = Array.isArray(payload.message_samples) ? payload.message_samples : [];
  if (messageSamples.length < 2 || messageSamples.length > 5) {
    errors.push('message_samples_count_out_of_range');
  }
  for (const [index, sample] of messageSamples.entries()) {
    const normalized = String(sample || '');
    if (normalized.length < 20 || normalized.length > 1024) {
      errors.push(`message_sample_${index + 1}_length_out_of_range`);
    }
  }

  const boundedMessages = [
    ['opt_in_message', 20, 320],
    ['opt_out_message', 20, 320],
    ['help_message', 20, 320],
  ];
  for (const [key, min, max] of boundedMessages) {
    const value = String(payload[key] || '');
    if (value.length < min || value.length > max) {
      errors.push(`${key}_length_out_of_range`);
    }
  }

  return errors;
}

function parseJsonObject(value) {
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

function nonEmptyOrNull(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  return normalized ? normalized : null;
}

function buildSandboxFieldPreview(restaurant, websiteUrl, campaignPayloads) {
  const appBase = resolvePublicAppBaseUrl();
  const menuUrl = restaurant.website_slug ? `${appBase}/m/${restaurant.website_slug}` : null;
  const displayName = String(restaurant.name || 'Settro Restaurant').slice(0, 48);
  const businessName = String(restaurant.dba_name || restaurant.legal_business_name || restaurant.name || 'Settro Restaurant').slice(0, 48);
  const endUserLookup = buildEndUserValueLookup(restaurant);

  const campaignRegistrationFields = {};
  if (COMPLIANCE_V2_ENABLED) {
    for (const [intent, payload] of Object.entries(campaignPayloads || {})) {
      campaignRegistrationFields[intent] = {
        intent,
        usecase: payload?.us_app_to_person_usecase || null,
        ...(payload || {}),
      };
    }
  } else {
    campaignRegistrationFields.create_usa2p_campaign = {
      MessagingServiceSid: restaurant.twilio_messaging_service_sid || '[required before submit]',
      BrandRegistrationSid: restaurant.twilio_brand_sid || '[created in brand_registration step]',
      ...((campaignPayloads || {}).transactional || {}),
    };
  }

  return {
    trust_hub_customer_profile: {
      create_customer_profile: {
        FriendlyName: `${displayName} Customer Profile`,
        Email: nonEmptyOrNull(restaurant.rep_email),
        PolicySid: PROFILE_POLICY_ENV || '[auto-resolved]',
        StatusCallback: process.env.AGENCY_TRUST_STATUS_CALLBACK_URL || null,
      },
      create_business_end_user: {
        FriendlyName: `${businessName} Business`,
        Type: '[auto-resolved: business end-user type]',
        Attributes: buildEndUserAttributes(restaurant, null, 'business'),
      },
      create_representative_end_user: {
        FriendlyName: `${businessName} Representative`,
        Type: '[auto-resolved: representative end-user type]',
        Attributes: buildEndUserAttributes(restaurant, null, 'representative'),
      },
      assign_customer_profile_entities: {
        business_end_user_sid: '[created in this step]',
        representative_end_user_sid: '[created in this step]',
      },
      evaluate_customer_profile: {
        PolicySid: PROFILE_POLICY_ENV || '[auto-resolved]',
      },
      attribute_lookup: endUserLookup,
    },
    trust_hub_a2p_profile: {
      create_trust_product: {
        FriendlyName: `${displayName} A2P Profile`,
        Email: nonEmptyOrNull(restaurant.rep_email),
        PolicySid: A2P_POLICY_ENV || '[auto-resolved]',
        StatusCallback: process.env.AGENCY_TRUST_STATUS_CALLBACK_URL || null,
      },
      assign_trust_product_entities: {
        customer_profile_sid: restaurant.twilio_customer_profile_sid || '[created in trust_hub_customer_profile step]',
        business_end_user_sid: '[created in trust_hub_customer_profile step]',
        representative_end_user_sid: '[created in trust_hub_customer_profile step]',
      },
      evaluate_trust_product: {
        PolicySid: A2P_POLICY_ENV || '[auto-resolved]',
      },
    },
    brand_registration: {
      create_brand_registration: {
        CustomerProfileBundleSid: restaurant.twilio_customer_profile_sid || '[customer_profile_sid from Trust Hub]',
        A2PProfileBundleSid: restaurant.twilio_a2p_profile_bundle_sid || '[a2p_profile_bundle_sid from Trust Hub]',
        BrandType: deriveBrandType(restaurant),
        SkipAutomaticSecVet: false,
      },
    },
    campaign_registration: {
      ...campaignRegistrationFields,
      website_inputs: {
        website: websiteUrl,
        proposed_domain: buildDomainFromProposal(restaurant),
        custom_domain: normalizeUrl(restaurant.custom_domain),
        live_submission_website: buildSubmissionWebsiteUrl(restaurant, { live: true }),
        menu_tab_url: menuUrl,
      },
    },
  };
}

function buildSandboxA2PPreview(restaurant) {
  const now = new Date().toISOString();
  const missingFields = missingA2PFields(restaurant, { forSubmission: true });
  const hasWebsiteSlug = Boolean(restaurant.website_slug);
  const websiteUrl = hasWebsiteSlug
    ? (buildSubmissionWebsiteUrl(restaurant, { live: false }) || buildPublicWebsiteUrl(restaurant))
    : null;
  const liveWebsiteUrl = hasWebsiteSlug ? buildSubmissionWebsiteUrl(restaurant, { live: true }) : null;
  const campaignProfiles = hasWebsiteSlug
    ? buildCampaignProfiles(restaurant, { live: false })
    : { profiles: [], snapshot: null };
  const campaignPayloads = {};
  for (const profile of campaignProfiles.profiles || []) {
    campaignPayloads[profile.intent] = {
      ...profile,
      website: profile.website || websiteUrl,
    };
  }
  const campaignPayload = campaignPayloads.transactional || null;

  const checks = {
    has_website_slug: hasWebsiteSlug,
    has_compliance_snapshot: Boolean(campaignProfiles?.snapshot),
    has_live_owned_verified_domain: Boolean(liveWebsiteUrl),
    has_twilio_subaccount: Boolean(restaurant.twilio_subaccount_sid),
    has_twilio_number: Boolean(restaurant.twilio_phone_number_sid || restaurant.twilio_number),
    has_messaging_service: Boolean(restaurant.twilio_messaging_service_sid),
    has_event_sink: Boolean(restaurant.twilio_event_sink_sid),
    has_event_subscription: Boolean(restaurant.twilio_event_subscription_sid),
    missing_required_a2p_fields: missingFields.length,
  };

  const blockers = [];
  if (!checks.has_website_slug) blockers.push('website_slug');
  if (!checks.has_twilio_subaccount) blockers.push('twilio_subaccount_sid');
  if (!checks.has_twilio_number) blockers.push('twilio_phone_number_sid');
  if (!checks.has_messaging_service) blockers.push('twilio_messaging_service_sid');
  if (missingFields.length > 0) {
    for (const field of missingFields) blockers.push(`missing:${field}`);
  }

  const payloadValidationErrors = [];
  if (Object.keys(campaignPayloads).length === 0) {
    payloadValidationErrors.push('campaign_payload_missing');
  } else {
    for (const [intent, payload] of Object.entries(campaignPayloads)) {
      const intentErrors = validateSandboxCampaignPayload(payload);
      for (const error of intentErrors) {
        payloadValidationErrors.push(`${intent}:${error}`);
      }
    }
  }
  for (const issue of payloadValidationErrors) blockers.push(`payload:${issue}`);

  return {
    mode: 'sandbox',
    generated_at: now,
    ready_to_submit: blockers.length === 0,
    blockers,
    missing_fields: missingFields,
    checks,
    website_url: websiteUrl,
    campaign_payload: campaignPayload,
    campaign_payloads: campaignPayloads,
    compliance_snapshot: campaignProfiles?.snapshot || null,
    field_preview: buildSandboxFieldPreview(restaurant, websiteUrl, campaignPayloads),
    payload_validation_errors: payloadValidationErrors,
    domain: {
      auto_purchase_domain: AUTO_PURCHASE_DOMAIN,
      proposed_domain: buildDomainFromProposal(restaurant),
      proposed_domain_price_usd: restaurant.proposed_domain_price_usd || null,
      domain_purchase_status: restaurant.domain_purchase_status || null,
      custom_domain: normalizeUrl(restaurant.custom_domain),
      vercel_domain_verified: Boolean(restaurant.vercel_domain_verified),
      effective_sandbox_website: websiteUrl,
      effective_live_website: liveWebsiteUrl,
    },
    twilio_refs: {
      subaccount_sid: restaurant.twilio_subaccount_sid || null,
      phone_number_sid: restaurant.twilio_phone_number_sid || null,
      phone_number: restaurant.twilio_number || null,
      messaging_service_sid: restaurant.twilio_messaging_service_sid || null,
      event_sink_sid: restaurant.twilio_event_sink_sid || null,
      event_subscription_sid: restaurant.twilio_event_subscription_sid || null,
      brand_sid: restaurant.twilio_brand_sid || null,
      campaign_sid: restaurant.twilio_campaign_sid || null,
      usa2p_sid: restaurant.twilio_usa2p_sid || null,
    },
    notes: [
      'Sandbox mode never creates or submits Trust Hub, BrandRegistration, or Usa2p campaign resources.',
      'Use this preview to verify deterministic auto-fill payloads and readiness before enabling auto-submit.',
    ],
  };
}

function sandboxStatusMessage(preview) {
  if (preview.ready_to_submit) {
    return 'Sandbox mode active: preflight passed. Enable AGENCY_AUTO_SUBMIT_ENABLED=true to perform real submission.';
  }
  const blockerPreview = (preview.blockers || []).slice(0, 6).join(', ');
  return `Sandbox mode active: preflight blocked by ${blockerPreview || 'unknown blockers'}.`;
}

async function getRestaurant(restaurantId) {
  emitDebug('restaurant_lookup_requested', {
    restaurant_id: restaurantId,
  });
  const result = await query(
    `SELECT *
     FROM restaurants
     WHERE id = $1
     LIMIT 1`,
    [restaurantId],
  );

  const restaurant = result.rows[0] || null;
  emitDebug('restaurant_lookup_completed', {
    restaurant_id: restaurantId,
    found: Boolean(restaurant),
  });
  return restaurant;
}

async function updateRestaurant(restaurantId, updates, context = {}) {
  const keys = Object.keys(updates);
  if (keys.length === 0) return;

  const sets = [];
  const values = [];

  keys.forEach((key, index) => {
    sets.push(`${key} = $${index + 1}`);
    values.push(updates[key]);
  });

  values.push(restaurantId);

  await query(
    `UPDATE restaurants
     SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $${values.length}`,
    values,
  );

  emitDebug('restaurant_updated', {
    ...(context || {}),
    restaurant_id: restaurantId,
    update_fields: keys,
  });
}

async function beginWorkflowRun(restaurantId, workflowKey, context = {}) {
  emitInfo('workflow_run_request', {
    ...context,
    restaurant_id: restaurantId,
    workflow_key: workflowKey,
  });
  emitDebug('workflow_run_begin_requested', {
    ...context,
    restaurant_id: restaurantId,
    workflow_key: workflowKey,
  });
  try {
    const result = await query(
      `INSERT INTO agency_workflow_runs (restaurant_id, workflow_key, status, current_step)
       VALUES ($1, $2, 'running', 'queued')
       RETURNING id`,
      [restaurantId, workflowKey],
    );
    emitDebug('workflow_run_begin_created', {
      ...context,
      restaurant_id: restaurantId,
      workflow_key: workflowKey,
    });
    return result.rows[0]?.id || null;
  } catch (error) {
    if (error?.code === '23505') {
      emitDebug('workflow_run_already_running', {
        ...context,
        restaurant_id: restaurantId,
        workflow_key: workflowKey,
      });
      return null;
    }
    emitError('workflow_run_begin_failed', error, {
      ...context,
      restaurant_id: restaurantId,
      workflow_key: workflowKey,
    });
    throw error;
  }
}

async function setWorkflowRunStep(workflowRunId, step, context = {}) {
  if (!workflowRunId) return;
  emitDebug('workflow_run_step', {
    ...context,
    workflow_run_id: workflowRunId,
    workflow_step: step,
  });
  await query(
    `UPDATE agency_workflow_runs
     SET current_step = $2,
         updated_at = NOW()
     WHERE id = $1`,
    [workflowRunId, step],
  );
}

async function completeWorkflowRun(workflowRunId, context = {}) {
  if (!workflowRunId) return;
  emitDebug('workflow_run_complete_requested', {
    ...context,
    workflow_run_id: workflowRunId,
  });
  await query(
    `UPDATE agency_workflow_runs
     SET status = 'completed',
         completed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [workflowRunId],
  );
}

async function failWorkflowRun(workflowRunId, errorMessage, context = {}) {
  if (!workflowRunId) return;
  emitDebug('workflow_run_failed_requested', {
    ...context,
    workflow_run_id: workflowRunId,
    message: errorMessage,
  });
  await query(
    `UPDATE agency_workflow_runs
     SET status = 'failed',
         last_error = $2,
         completed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [workflowRunId, String(errorMessage || 'workflow_failed').slice(0, 4000)],
  );
}

async function setActionRequired(restaurantId, message, extra = {}, context = {}) {
  emitWarn('agency_action_required', {
    ...context,
    restaurant_id: restaurantId,
    reason: message,
  });
  await updateRestaurant(
    restaurantId,
    {
      agency_setup_status: 'action_required',
      agency_last_error: message,
      agency_last_error_at: new Date().toISOString(),
      ...extra,
    },
    context,
  );
}

async function ensureWebsite(restaurant, context = {}, options = {}) {
  emitDebug('website_generation_requested', {
    ...context,
    restaurant_id: restaurant.id,
  });
  const forceRegeneration = Boolean(options?.forceRegeneration);
  const existingHtml = String(restaurant.generated_website_html || '');
  const existingLooksBroken =
    existingHtml.includes('{{#if') ||
    existingHtml.includes('{{/if}}') ||
    existingHtml.includes('{{') ||
    !existingHtml.includes('<style');
  const generatedDigits = digits(existingHtml);
  const twilioDigits = digits(restaurant.twilio_number || '');
  const twilioNumberMissingFromSite =
    twilioDigits.length >= 10 && !generatedDigits.includes(twilioDigits.slice(-10));
  const hasDefaultAssets =
    existingHtml.includes('/assets/default-logo.svg') || existingHtml.includes('/assets/default-hero.jpg');
  const canRefreshAssets = Boolean(restaurant.existing_website_url || restaurant.google_place_id);
  const shouldRefreshAssets = hasDefaultAssets && canRefreshAssets;
  const shouldRegenerate =
    forceRegeneration || existingLooksBroken || twilioNumberMissingFromSite || shouldRefreshAssets;

  if (restaurant.generated_website_html && restaurant.website_generated_at && !shouldRegenerate) {
    emitInfo('website_generation_skipped', {
      ...context,
      restaurant_id: restaurant.id,
      reason: 'already_generated',
      slug: restaurant.website_slug,
    });
    return restaurant.website_slug;
  }

  emitInfo('website_generation_required', {
    ...context,
    restaurant_id: restaurant.id,
    reason: forceRegeneration
      ? 'force_regeneration'
      : existingLooksBroken
        ? 'existing_generation_invalid'
        : twilioNumberMissingFromSite
          ? 'twilio_number_not_reflected'
          : shouldRefreshAssets
            ? 'refresh_default_assets'
            : 'generation_missing',
    force_regeneration: forceRegeneration,
    has_twilio_number: Boolean(restaurant.twilio_number),
    twilio_number_missing_from_site: twilioNumberMissingFromSite,
  });
  const previousComplianceSnapshot = parseComplianceSnapshot(restaurant?.a2p_compliance_snapshot);
  const previousComplianceHash = String(previousComplianceSnapshot?.hash || '').trim() || null;
  let generated;
  try {
    generated = await generateA2PWebsite(restaurant, context);
  } catch (error) {
    const message = String(error?.message || 'website_generation_failed').slice(0, 1800);
    emitError('website_generation_failed', error, {
      ...context,
      restaurant_id: restaurant.id,
    });
    await updateRestaurant(
      restaurant.id,
      {
        agency_setup_status: 'action_required',
        agency_last_error: message,
        agency_last_error_at: new Date().toISOString(),
      },
      context,
    );
    throw error;
  }
  emitDebug('website_generated', {
    ...context,
    restaurant_id: restaurant.id,
    slug: generated?.slug,
  });

  try {
    const refreshed = await getRestaurant(restaurant.id);
    const nextComplianceSnapshot = parseComplianceSnapshot(refreshed?.a2p_compliance_snapshot);
    const nextComplianceHash = String(nextComplianceSnapshot?.hash || '').trim() || null;
    const wasApproved = normalizedStatus(restaurant?.a2p_status) === 'APPROVED';

    if (
      wasApproved
      && previousComplianceHash
      && nextComplianceHash
      && previousComplianceHash !== nextComplianceHash
    ) {
      const correlationId = context?.correlation_id || newCorrelationId();
      const requestId = newCorrelationId();
      await query(
        `INSERT INTO agency_outbox (event_type, restaurant_id, payload, idempotency_key, status)
         VALUES (
           'restaurant.agency.setup.requested',
           $1,
           jsonb_build_object(
             'source', 'compliance_drift',
             'force', true,
             'correlation_id', $2,
             'request_id', $3,
             'compliance_hash', $4
           ),
           'restaurant.agency.setup.requested:' || $1::text || ':compliance_drift:' || $4::text,
           'pending'
         )
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [restaurant.id, correlationId, requestId, nextComplianceHash],
      );

      emitWarn('compliance_drift_detected', {
        ...context,
        restaurant_id: restaurant.id,
        previous_hash: previousComplianceHash,
        next_hash: nextComplianceHash,
      });
    }
  } catch (error) {
    emitWarn('compliance_drift_check_failed', {
      ...context,
      restaurant_id: restaurant.id,
      error: error?.message || 'compliance_drift_check_failed',
    });
  }
  return generated.slug;
}

function extractDomainHost(urlValue) {
  const value = normalizeUrl(urlValue);
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return String(parsed.hostname || '').toLowerCase();
  } catch {
    return null;
  }
}

function toE164(value) {
  const digitsOnly = digits(value);
  if (!digitsOnly) return null;
  if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) return `+${digitsOnly}`;
  if (digitsOnly.length === 10) return `+1${digitsOnly}`;
  if (digitsOnly.startsWith('+')) return digitsOnly;
  if (digitsOnly.length > 11 && String(value).startsWith('+')) return `+${digitsOnly}`;
  return null;
}

function pickDomainContactInfo(restaurant, schema = null) {
  const firstName = String(restaurant?.rep_first_name || '').trim() || 'Owner';
  const lastName = String(restaurant?.rep_last_name || '').trim() || 'Operator';
  const email = String(restaurant?.rep_email || '').trim();
  const phone = toE164(restaurant?.rep_phone || restaurant?.primary_forward_number);
  const address1 = String(restaurant?.street_address || '').trim();
  const city = String(restaurant?.city || '').trim();
  const state = String(restaurant?.state || '').trim();
  const zip = String(restaurant?.zip_code || '').trim();

  if (!email || !phone || !address1 || !city || !state || !zip) {
    throw new Error('Missing required domain purchase contact fields (rep_email, rep_phone, street_address, city, state, zip_code)');
  }

  const contact = {
    firstName,
    lastName,
    email,
    phone,
    address1,
    address2: String(restaurant?.street_address_2 || '').trim() || undefined,
    city,
    state,
    zip,
    country: 'US',
    companyName: String(restaurant?.legal_business_name || restaurant?.dba_name || restaurant?.name || '').trim() || undefined,
  };

  const requiredAdditionalFields = Array.isArray(schema?.required)
    ? schema.required.map((entry) => String(entry || '').trim()).filter(Boolean)
    : [];

  if (requiredAdditionalFields.length > 0) {
    contact.additional = {};
    for (const field of requiredAdditionalFields) {
      if (field in contact) continue;
      if (field === 'companyName') {
        contact.additional[field] = contact.companyName || `${firstName} ${lastName}`.trim();
      } else if (field === 'country') {
        contact.additional[field] = 'US';
      } else if (field === 'state') {
        contact.additional[field] = state;
      } else {
        contact.additional[field] = String(restaurant?.[field] || '').trim() || 'N/A';
      }
    }
  }

  return contact;
}

async function maybeRankDomainCandidatesWithAi(restaurant, candidates, context = {}) {
  if (!DOMAIN_AI_RANK_ENABLED) return {};

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || !Array.isArray(candidates) || candidates.length === 0) {
    return {};
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_BASE_URL || process.env.WEB_BASE_URL || 'https://settro.net',
        'X-Title': 'Settro Agency Domain Ranker',
      },
      body: JSON.stringify({
        model: process.env.AGENCY_DOMAIN_AI_MODEL || process.env.OPENROUTER_MODEL || 'openai/gpt-4.1-mini',
        temperature: 0,
        max_tokens: 600,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Rank domain options for brand fit. Return JSON object with key "scores" mapping domain->0..1 float. Keep objective and concise.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              businessName: restaurant?.dba_name || restaurant?.legal_business_name || restaurant?.name || 'Restaurant',
              city: restaurant?.city || null,
              state: restaurant?.state || null,
              domains: candidates.map((entry) => entry.domain),
            }),
          },
        ],
      }),
    });

    if (!response.ok) return {};
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') return {};
    const parsed = JSON.parse(content);
    const scores = parsed?.scores && typeof parsed.scores === 'object' ? parsed.scores : {};
    const normalized = {};
    for (const [domain, score] of Object.entries(scores)) {
      const numeric = Number(score);
      if (Number.isFinite(numeric)) {
        normalized[String(domain).toLowerCase()] = Math.max(0, Math.min(1, numeric));
      }
    }
    emitDebug('domain_ai_rank_completed', {
      ...context,
      restaurant_id: restaurant?.id || null,
      scored_candidates: Object.keys(normalized).length,
    });
    return normalized;
  } catch {
    return {};
  }
}

async function selectDomainProposal(restaurant, context = {}) {
  const supportedTlds = parseSupportedTlds();
  const candidates = generateDomainCandidates(restaurant, supportedTlds);
  if (candidates.length === 0) {
    return {
      selected: null,
      ranked: [],
      candidates: [],
    };
  }

  const availabilityResults = await getBulkDomainAvailability(candidates.map((entry) => entry.domain));
  const availabilityByDomain = {};
  for (const result of availabilityResults) {
    const domain = String(result?.domain || '').toLowerCase();
    if (!domain) continue;
    availabilityByDomain[domain] = Boolean(result?.available);
  }

  const availableDomains = candidates
    .map((entry) => entry.domain)
    .filter((domain) => availabilityByDomain[String(domain).toLowerCase()]);

  const priceByDomain = {};
  for (const domain of availableDomains) {
    try {
      const pricePayload = await getDomainPrice(domain);
      const priceUsd = extractPriceUsd(pricePayload);
      if (Number.isFinite(priceUsd)) {
        priceByDomain[String(domain).toLowerCase()] = Number(priceUsd.toFixed(2));
      }
    } catch (error) {
      emitWarn('domain_price_lookup_failed', {
        ...context,
        restaurant_id: restaurant.id,
        domain,
        error: error?.message || 'price_lookup_failed',
      });
    }
  }

  const aiRankByDomain = await maybeRankDomainCandidatesWithAi(restaurant, candidates, context);
  const ordered = chooseBestDomainCandidate({
    restaurant,
    candidates,
    availabilityByDomain,
    priceByDomain,
    aiRankByDomain,
    maxPriceUsd: DOMAIN_MAX_PRICE_USD,
  });

  const rankedList = [];
  if (ordered) {
    rankedList.push(ordered);
  }

  const selected = ordered
    ? {
        domain: ordered.domain,
        tld: ordered.tld,
        priceUsd: ordered.priceUsd,
      }
    : null;

  emitWorkflowEvent('domain_candidates_generated', {
    ...context,
    restaurant_id: restaurant.id,
    candidate_count: candidates.length,
    available_count: availableDomains.length,
    priced_count: Object.keys(priceByDomain).length,
    selected_domain: selected?.domain || null,
  });

  return {
    selected,
    ranked: rankedList,
    candidates,
    availabilityByDomain,
    priceByDomain,
    aiRankByDomain,
  };
}

async function ensureDomainAutomation(restaurant, context = {}) {
  const nowIso = new Date().toISOString();
  const manualCustomDomain = normalizeUrl(restaurant?.custom_domain);
  const manualExisting = Boolean(manualCustomDomain) && !restaurant?.domain_order_id && !restaurant?.proposed_domain;

  if (manualExisting) {
    await updateRestaurant(
      restaurant.id,
      {
        domain_purchase_status: 'ready_for_a2p',
        domain_last_error: null,
        domain_last_error_at: null,
      },
      context,
    );
    emitWorkflowEvent('domain_manual_existing_detected', {
      ...context,
      restaurant_id: restaurant.id,
      custom_domain: manualCustomDomain,
    });
    return {
      status: 'ready_for_a2p',
      website_url: manualCustomDomain,
      proposed_domain: null,
      purchased_domain: manualCustomDomain,
    };
  }

  let current = restaurant;
  let proposedDomain = buildDomainFromProposal(current);
  let proposedPriceUsd = Number(current?.proposed_domain_price_usd || 0);
  if (!Number.isFinite(proposedPriceUsd) || proposedPriceUsd <= 0) {
    proposedPriceUsd = DOMAIN_MAX_PRICE_USD;
  }

  if (!proposedDomain) {
    const proposal = await selectDomainProposal(current, context);
    if (!proposal.selected?.domain) {
      await updateRestaurant(
        current.id,
        {
          domain_purchase_status: 'action_required',
          domain_last_error: `No available .com/.net domains under $${DOMAIN_MAX_PRICE_USD.toFixed(2)} for this restaurant.`,
          domain_last_error_at: nowIso,
        },
        context,
      );
      emitWorkflowEvent('domain_candidate_selection_failed', {
        ...context,
        restaurant_id: current.id,
      });
      return { status: 'action_required', reason: 'no_candidates_under_cap' };
    }

    proposedDomain = proposal.selected.domain;
    proposedPriceUsd = Number(proposal.selected.priceUsd || 0);
    await updateRestaurant(
      current.id,
      {
        proposed_domain: proposedDomain,
        proposed_domain_tld: proposal.selected.tld,
        proposed_domain_price_usd: proposedPriceUsd,
        domain_purchase_status: 'proposed',
        domain_selected_at: nowIso,
        domain_last_error: null,
        domain_last_error_at: null,
      },
      context,
    );
    emitWorkflowEvent('domain_candidate_selected', {
      ...context,
      restaurant_id: current.id,
      proposed_domain: proposedDomain,
      proposed_domain_price_usd: proposedPriceUsd,
    });
    current = (await getRestaurant(current.id)) || current;
  }

  if (!AUTO_PURCHASE_DOMAIN) {
    await updateRestaurant(
      current.id,
      {
        domain_purchase_status: 'purchase_disabled',
        domain_order_status: 'purchase_disabled',
        domain_last_error: null,
        domain_last_error_at: null,
      },
      context,
    );
    emitWorkflowEvent('domain_purchase_disabled', {
      ...context,
      restaurant_id: current.id,
      proposed_domain: proposedDomain,
    });
  } else {
    let effectiveDomain = extractDomainHost(current.custom_domain) || proposedDomain;
    const status = normalizeDomainStatus(current.domain_purchase_status);
    const canPurchase = !current.custom_domain && (!current.domain_order_id || status === 'order_failed' || status === 'proposed');

    if (canPurchase) {
      const schema = await getContactInfoSchema(effectiveDomain);
      const contactInformation = pickDomainContactInfo(current, schema);
      const order = await buySingleDomain(effectiveDomain, {
        autoRenew: true,
        years: Math.max(1, DOMAIN_YEARS),
        expectedPrice: Number(proposedPriceUsd || DOMAIN_MAX_PRICE_USD),
        contactInformation,
      });
      await updateRestaurant(
        current.id,
        {
          domain_order_id: order?.orderId || null,
          domain_order_status: 'purchasing',
          domain_purchase_status: 'purchase_pending',
          domain_last_error: null,
          domain_last_error_at: null,
        },
        context,
      );
      emitWorkflowEvent('domain_purchase_started', {
        ...context,
        restaurant_id: current.id,
        proposed_domain: effectiveDomain,
        domain_order_id: order?.orderId || null,
      });
      current = (await getRestaurant(current.id)) || current;
    }

    if (current.domain_order_id) {
      const order = await getDomainOrder(current.domain_order_id);
      const orderStatus = parseOrderStatus(order);
      if (orderStatus === 'failed') {
        const reason = String(order?.error?.message || order?.error || 'Domain order failed').slice(0, 1800);
        await updateRestaurant(
          current.id,
          {
            domain_purchase_status: 'order_failed',
            domain_order_status: 'failed',
            domain_last_error: reason,
            domain_last_error_at: new Date().toISOString(),
          },
          context,
        );
        emitWorkflowEvent('domain_order_failed', {
          ...context,
          restaurant_id: current.id,
          domain_order_id: current.domain_order_id,
          error: reason,
        });
        return { status: 'action_required', reason: 'order_failed' };
      }

      if (orderStatus === 'completed') {
        const purchasedDomain = extractDomainHost(current.custom_domain) || proposedDomain;
        await updateRestaurant(
          current.id,
          {
            custom_domain: normalizeUrl(`https://${purchasedDomain}`),
            domain_purchase_status: 'purchased',
            domain_order_status: 'completed',
            domain_purchased_at: new Date().toISOString(),
            domain_last_error: null,
            domain_last_error_at: null,
          },
          context,
        );
        emitWorkflowEvent('domain_order_completed', {
          ...context,
          restaurant_id: current.id,
          domain_order_id: current.domain_order_id,
          purchased_domain: purchasedDomain,
        });
        current = (await getRestaurant(current.id)) || current;
      }

      if (orderStatus === 'pending') {
        await updateRestaurant(
          current.id,
          {
            domain_purchase_status: 'purchase_pending',
            domain_order_status: String(order?.status || 'purchasing').toLowerCase(),
          },
          context,
        );
      }
    }
  }

  const project = await ensureProjectForRestaurant(current);
  await updateRestaurant(
    current.id,
    {
      vercel_project_id: project.projectId,
      vercel_project_name: project.projectName,
      domain_purchase_status: 'project_ready',
      domain_last_error: null,
      domain_last_error_at: null,
    },
    context,
  );
  emitWorkflowEvent('vercel_project_ready', {
    ...context,
    restaurant_id: current.id,
    vercel_project_id: project.projectId,
    vercel_project_name: project.projectName,
  });

  const deployment = await deployRestaurantWebsiteToVercel(current, project.projectName);
  await updateRestaurant(
    current.id,
    {
      vercel_deployment_id: deployment.deploymentId,
      vercel_deployment_url: deployment.deploymentUrl,
      domain_purchase_status: 'deployed',
    },
    context,
  );
  emitWorkflowEvent('vercel_deployment_ready', {
    ...context,
    restaurant_id: current.id,
    vercel_project_name: project.projectName,
    vercel_deployment_id: deployment.deploymentId,
    vercel_deployment_url: deployment.deploymentUrl,
  });

  if (!AUTO_PURCHASE_DOMAIN) {
    return {
      status: 'purchase_disabled',
      proposed_domain: proposedDomain,
      website_url: deployment.deploymentUrl,
      ready_for_a2p: false,
    };
  }

  const purchasedDomain = extractDomainHost((await getRestaurant(current.id))?.custom_domain || current.custom_domain) || proposedDomain;
  if (!purchasedDomain) {
    return {
      status: 'purchase_pending',
      proposed_domain: proposedDomain,
      ready_for_a2p: false,
    };
  }

  let attachedDomain;
  try {
    attachedDomain = await addProjectDomain(project.projectName, purchasedDomain);
    emitWorkflowEvent('domain_attached', {
      ...context,
      restaurant_id: current.id,
      domain: purchasedDomain,
      verified: Boolean(attachedDomain?.verified),
    });
  } catch (error) {
    if (Number(error?.status) !== 400 || !String(error?.message || '').toLowerCase().includes('already')) {
      await updateRestaurant(
        current.id,
        {
          domain_purchase_status: 'action_required',
          domain_last_error: String(error?.message || 'Domain attach failed').slice(0, 1800),
          domain_last_error_at: new Date().toISOString(),
        },
        context,
      );
      return {
        status: 'action_required',
        reason: 'domain_attach_failed',
      };
    }
  }

  await updateRestaurant(
    current.id,
    {
      domain_purchase_status: 'domain_attached',
    },
    context,
  );

  const verified = attachedDomain?.verified
    ? attachedDomain
    : await verifyProjectDomain(project.projectName, purchasedDomain).catch(() => null);

  const isVerified = Boolean(verified?.verified);
  if (!isVerified) {
    await updateRestaurant(
      current.id,
      {
        domain_purchase_status: 'domain_attached',
        vercel_domain_verified: false,
        domain_last_error: 'Domain attached but verification is still pending.',
        domain_last_error_at: new Date().toISOString(),
      },
      context,
    );
    return {
      status: 'domain_verification_pending',
      proposed_domain: proposedDomain,
      purchased_domain: purchasedDomain,
      ready_for_a2p: false,
    };
  }

  await updateRestaurant(
    current.id,
    {
      domain_purchase_status: 'ready_for_a2p',
      vercel_domain_verified: true,
      custom_domain: normalizeUrl(`https://${purchasedDomain}`),
      domain_last_error: null,
      domain_last_error_at: null,
    },
    context,
  );
  emitWorkflowEvent('domain_verified', {
    ...context,
    restaurant_id: current.id,
    domain: purchasedDomain,
  });

  return {
    status: 'ready_for_a2p',
    proposed_domain: proposedDomain,
    purchased_domain: purchasedDomain,
    website_url: normalizeUrl(`https://${purchasedDomain}`),
    ready_for_a2p: true,
  };
}

async function choosePhoneNumber(restaurant, twilioAuth, context = {}) {
  const normalizedForwardNumber = normalizeUsForwardNumber(restaurant?.primary_forward_number);
  const stateCode = String(restaurant?.state || '').trim().toUpperCase();
  const areaCode = parseAreaCode(normalizedForwardNumber);

  emitDebug('phone_number_search_start', {
    ...context,
    restaurant_id: restaurant?.id,
    has_valid_forward_number: Boolean(normalizedForwardNumber),
    has_area_code: Boolean(areaCode),
    state: stateCode || null,
    account_sid_suffix: String(twilioAuth?.accountSid || '').slice(-4),
  });

  if (!normalizedForwardNumber) {
    emitWarn('phone_number_search_invalid_forward_number', {
      ...context,
      restaurant_id: restaurant?.id,
      primary_forward_number: restaurant?.primary_forward_number || null,
      state: stateCode || null,
    });
    return {
      status: 'missing_forward_number',
      reason: 'invalid_or_missing_forward_number',
      winner: null,
      scored: [],
      candidate_count: 0,
      search_strategies: [],
    };
  }

  const candidateMap = new Map();
  const searchStrategies = [];

  const pushCandidates = (strategy, numbers = []) => {
    for (const number of numbers || []) {
      const phoneNumber = String(number?.phone_number || '').trim();
      if (!phoneNumber) continue;

      const existing = candidateMap.get(phoneNumber);
      if (!existing) {
        candidateMap.set(phoneNumber, {
          ...number,
          selection_strategies: [strategy],
        });
      } else if (Array.isArray(existing.selection_strategies) && !existing.selection_strategies.includes(strategy)) {
        existing.selection_strategies.push(strategy);
      }
    }
  };

  const nearDistance = Number.isFinite(Number(process.env.AGENCY_TWILIO_NEAR_DISTANCE))
    ? Number(process.env.AGENCY_TWILIO_NEAR_DISTANCE)
    : 50;

  const nearCandidates = await listAvailableLocalNumbers({
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    nearNumber: normalizedForwardNumber,
    distance: nearDistance,
    limit: 50,
  });
  searchStrategies.push('near');
  pushCandidates('near', nearCandidates);
  emitDebug('phone_number_search_near_number', {
    ...context,
    restaurant_id: restaurant.id,
    near_number: normalizedForwardNumber,
    distance: nearDistance,
    candidate_count: nearCandidates.length,
  });

  if (areaCode) {
    const areaCandidates = await listAvailableLocalNumbers({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      areaCode,
      limit: 50,
    });
    searchStrategies.push('area');
    pushCandidates('area', areaCandidates);
    emitDebug('phone_number_search_area_code', {
      ...context,
      restaurant_id: restaurant.id,
      area_code: areaCode,
      candidate_count: areaCandidates.length,
    });
  } else {
    emitWarn('phone_number_search_no_area_code', {
      ...context,
      restaurant_id: restaurant?.id,
      primary_forward_number: normalizedForwardNumber,
      state: stateCode || null,
    });
  }

  if (!candidateMap.size && stateCode) {
    const stateCandidates = await listAvailableLocalNumbers({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      inRegion: stateCode,
      limit: 50,
    });
    searchStrategies.push('state');
    pushCandidates('state', stateCandidates);
    emitDebug('phone_number_search_state_fallback', {
      ...context,
      restaurant_id: restaurant.id,
      state: stateCode,
      candidate_count: stateCandidates.length,
    });
  }

  const dedupedCandidates = Array.from(candidateMap.values());
  if (!dedupedCandidates.length) {
    emitWarn('phone_number_search_empty', {
      ...context,
      restaurant_id: restaurant.id,
      search_strategies: searchStrategies,
    });
    return {
      status: 'no_candidates',
      reason: 'no_inventory_in_search_scope',
      winner: null,
      scored: [],
      candidate_count: 0,
      search_strategies: searchStrategies,
    };
  }

  const scored = rankPhoneNumberCandidates(normalizedForwardNumber, dedupedCandidates);

  emitDebug('phone_number_scored_candidates', {
    ...context,
    restaurant_id: restaurant.id,
    candidate_count: scored.length,
    candidate_samples: scored.slice(0, 5).map((entry) => ({
      phone: entry.number?.phone_number || null,
      score: entry.score,
      locality: entry.number?.locality || null,
      strategy: entry.number?.selection_strategies || [],
      score_breakdown: entry.score_breakdown || null,
    })),
  });

  const winner = scored[0]?.number || null;
  emitDebug('phone_number_chosen', {
    ...context,
    restaurant_id: restaurant.id,
    chosen_phone: winner?.phone_number || null,
    chosen_score: scored[0]?.score || 0,
    chosen_score_breakdown: scored[0]?.score_breakdown || null,
    candidate_count: dedupedCandidates.length,
    search_strategies: searchStrategies,
  });
  if (winner?.phone_number) {
    emitInfo('phone_number_chosen', {
      ...context,
      restaurant_id: restaurant.id,
      chosen_phone: winner.phone_number,
      chosen_score: scored[0]?.score || 0,
      chosen_score_breakdown: scored[0]?.score_breakdown || null,
      chosen_strategy: winner?.selection_strategies || [],
      candidate_count: dedupedCandidates.length,
      search_strategies: searchStrategies,
    });
  } else {
    emitWarn('phone_number_chosen_failed', {
      ...context,
      restaurant_id: restaurant.id,
      candidate_count: dedupedCandidates.length,
      area_code: areaCode,
      search_strategies: searchStrategies,
    });
  }
  return {
    status: winner?.phone_number ? 'selected' : 'no_candidates',
    reason: winner?.phone_number ? null : 'ranking_no_winner',
    winner,
    scored,
    candidate_count: dedupedCandidates.length,
    search_strategies: searchStrategies,
  };
}

async function ensureSubaccountAndNumber(restaurant, context = {}) {
  const startMs = Date.now();
  const parent = parentTwilioCreds();
  emitInfo('subaccount_and_number_requested', {
    ...context,
    restaurant_id: restaurant.id,
    has_existing_subaccount: Boolean(restaurant.twilio_subaccount_sid),
    workflow_hint: restaurant.agency_setup_status || null,
  });

  let subaccountSid = restaurant.twilio_subaccount_sid || null;
  let subaccountAuthToken = null;

  if (subaccountSid && restaurant.twilio_subaccount_auth_token_enc) {
    try {
      subaccountAuthToken = decryptString(restaurant.twilio_subaccount_auth_token_enc);
      emitDebug('subaccount_auth_token_decrypted', {
        ...context,
        restaurant_id: restaurant.id,
        subaccount_sid: subaccountSid,
      });
    } catch {
      subaccountAuthToken = null;
      emitWarn('subaccount_auth_token_decrypt_failed', {
        ...context,
        restaurant_id: restaurant.id,
      });
    }
  }

  if (!subaccountSid) {
    emitDebug('subaccount_create_requested', {
      ...context,
      restaurant_id: restaurant.id,
    });
    if (!canEncrypt()) {
      throw new Error('AGENCY_ENCRYPTION_KEY is required to create/store subaccount credentials');
    }

    const friendlyName = `${String(restaurant.name || 'Settro Restaurant').slice(0, 50)}-${restaurant.id.slice(0, 8)}`;
    const sub = await createSubaccount(parent.accountSid, parent.authToken, friendlyName);

    subaccountSid = requireString(sub?.sid, 'Subaccount SID');
    subaccountAuthToken = requireString(sub?.auth_token, 'Subaccount auth token');
    emitDebug('subaccount_created', {
      ...context,
      restaurant_id: restaurant.id,
      subaccount_sid: subaccountSid,
    });

    await updateRestaurant(
      restaurant.id,
      {
        twilio_subaccount_sid: subaccountSid,
        twilio_subaccount_auth_token_enc: encryptString(subaccountAuthToken),
      },
      context,
    );
    emitInfo('subaccount_created_stored', {
      ...context,
      restaurant_id: restaurant.id,
      subaccount_sid: subaccountSid,
    });
  } else {
    emitDebug('subaccount_reused', {
      ...context,
      restaurant_id: restaurant.id,
      subaccount_sid: subaccountSid,
    });
  }

  if (!subaccountAuthToken) {
    throw new Error('Subaccount auth token is unavailable; cannot continue provisioning');
  }

  const twilioAuth = {
    accountSid: subaccountSid,
    authToken: subaccountAuthToken,
  };

  let messagingServiceSid = restaurant.twilio_messaging_service_sid || null;
  if (!messagingServiceSid) {
    emitDebug('messaging_service_create_requested', {
      ...context,
      restaurant_id: restaurant.id,
      account_sid_suffix: String(subaccountSid || '').slice(-4),
    });
    const service = await createMessagingService({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      friendlyName: `${String(restaurant.name || 'Settro')}-A2P`,
    });

    messagingServiceSid = requireString(service?.sid, 'Messaging service SID');
    emitDebug('messaging_service_created', {
      ...context,
      restaurant_id: restaurant.id,
      messaging_service_sid: messagingServiceSid,
    });
    await updateRestaurant(
      restaurant.id,
      {
        twilio_messaging_service_sid: messagingServiceSid,
      },
      context,
    );
  }

  if (!restaurant.twilio_number || !restaurant.twilio_phone_number_sid) {
    emitDebug('number_purchase_requested', {
      ...context,
      restaurant_id: restaurant.id,
      account_sid_suffix: String(subaccountSid || '').slice(-4),
    });
    const selection = await choosePhoneNumber(restaurant, twilioAuth, context);
    const selected = selection?.winner || null;
    if (!selected?.phone_number) {
      const isForwardNumberIssue = selection?.status === 'missing_forward_number';
      const actionRequiredReason = isForwardNumberIssue
        ? 'Forwarding number is missing or invalid. Add a valid US forwarding number to continue Twilio auto-purchase.'
        : 'No Twilio local number available in preferred near/area/state search scope. Manual selection required.';
      emitWarn('number_unavailable_for_restaurant', {
        ...context,
        restaurant_id: restaurant.id,
        selection_status: selection?.status || null,
        selection_reason: selection?.reason || null,
        search_strategies: selection?.search_strategies || [],
      });
      await setActionRequired(
        restaurant.id,
        actionRequiredReason,
        {
          twilio_number_status: 'action_required',
        },
        context,
      );
      return {
        status: 'action_required',
        messagingServiceSid,
        twilioAuth,
      };
    }

    const webhookBase = (process.env.BACKEND_WEBHOOK_BASE_URL || process.env.BACKEND_BASE_URL || '').replace(/\/+$/, '');
    if (!webhookBase) {
      throw new Error('BACKEND_WEBHOOK_BASE_URL or BACKEND_BASE_URL is required for Twilio number provisioning');
    }

    emitDebug('number_purchase_call', {
      ...context,
      restaurant_id: restaurant.id,
      phone_candidate: selected?.phone_number,
      selection_strategy: selected?.selection_strategies || [],
      selection_score: selection?.scored?.[0]?.score || 0,
      selection_score_breakdown: selection?.scored?.[0]?.score_breakdown || null,
      webhook_base: webhookBase,
    });
    const purchased = await purchaseIncomingPhoneNumber({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      phoneNumber: selected.phone_number,
      smsUrl: `${webhookBase}/sms/incoming`,
      voiceUrl: `${webhookBase}/voice/incoming`,
    });

    const phoneNumberSid = requireString(purchased?.sid, 'Phone number SID');
    const phoneNumber = requireString(purchased?.phone_number, 'Phone number');
    emitDebug('number_purchased', {
      ...context,
      restaurant_id: restaurant.id,
      phone_number: phoneNumber,
      phone_sid: phoneNumberSid,
      candidate: selected?.phone_number,
      selection_strategy: selected?.selection_strategies || [],
      selection_score: selection?.scored?.[0]?.score || 0,
      selection_score_breakdown: selection?.scored?.[0]?.score_breakdown || null,
    });

    emitDebug('number_add_to_messaging_service', {
      ...context,
      restaurant_id: restaurant.id,
      messaging_service_sid: messagingServiceSid,
      phone_sid: phoneNumberSid,
    });
    await addPhoneNumberToMessagingService({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      messagingServiceSid,
      phoneNumberSid,
    });

    const nextStatus =
      missingA2PFields(restaurant).length > 0 ? 'waiting_for_data' : 'number_provisioned';
    await updateRestaurant(
      restaurant.id,
      {
        twilio_phone_number_sid: phoneNumberSid,
        twilio_number: phoneNumber,
        twilio_number_status: 'pending',
        agency_setup_status: nextStatus,
        a2p_status:
          restaurant.a2p_status === 'approved'
            ? 'approved'
            : (missingA2PFields(restaurant).length > 0 ? (restaurant.a2p_status || 'not_started') : 'data_collected'),
      },
      context,
    );
    emitDebug('number_status_set_pending', {
      ...context,
      restaurant_id: restaurant.id,
      missing_a2p_fields: missingA2PFields(restaurant),
      new_status: nextStatus,
    });
    emitInfo('number_assigned_pending', {
      ...context,
      restaurant_id: restaurant.id,
      phone_number: phoneNumber,
      phone_sid: phoneNumberSid,
    });
  } else {
    emitInfo('number_already_assigned', {
      ...context,
      restaurant_id: restaurant.id,
      phone_number: restaurant.twilio_number,
      phone_sid: restaurant.twilio_phone_number_sid,
    });
  }

  emitDebug('subaccount_and_number_completed', {
    ...context,
    restaurant_id: restaurant.id,
    duration_ms: Date.now() - startMs,
    twilio_sid: String(subaccountSid || '').slice(-4),
  });

  return {
    status: 'ok',
    messagingServiceSid,
    twilioAuth,
  };
}

async function ensureEventStreams(restaurant, twilioAuth, context = {}) {
  const eventSecret = process.env.AGENCY_EVENT_STREAM_SECRET;
  const publicBase = process.env.AGENCY_PUBLIC_BASE_URL;
  emitDebug('event_streams_check', {
    ...context,
    restaurant_id: restaurant?.id,
    has_existing_sink: Boolean(restaurant?.twilio_event_sink_sid),
    has_existing_subscription: Boolean(restaurant?.twilio_event_subscription_sid),
  });

  if (!eventSecret || !publicBase) {
    emitWarn('event_streams_not_configured', {
      ...context,
      restaurant_id: restaurant?.id,
      reason: 'missing_secret_or_base_url',
    });
    return;
  }

  if (restaurant.twilio_event_sink_sid && restaurant.twilio_event_subscription_sid) {
    emitDebug('event_streams_already_configured', {
      ...context,
      restaurant_id: restaurant.id,
    });
    emitInfo('event_streams_already_configured', {
      ...context,
      restaurant_id: restaurant.id,
      twilio_event_sink_sid: restaurant.twilio_event_sink_sid,
      twilio_event_subscription_sid: restaurant.twilio_event_subscription_sid,
    });
    return;
  }

  const destination = `${publicBase.replace(/\/+$/, '')}/twilio/event-streams/${encodeURIComponent(eventSecret)}`;

  let sinkSid = restaurant.twilio_event_sink_sid;
  if (!sinkSid) {
    emitDebug('event_stream_sink_create_requested', {
      ...context,
      restaurant_id: restaurant.id,
      twilio_account_suffix: String(twilioAuth?.accountSid || '').slice(-4),
    });
    const sink = await createEventStreamSink({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      description: `Settro A2P Sink ${restaurant.id.slice(0, 8)}`,
      destination,
      context: withContext(context, { twilio_step: 'create_event_stream_sink' }),
    });
    sinkSid = sink?.sid;
    emitDebug('event_stream_sink_created', {
      ...context,
      restaurant_id: restaurant.id,
      sink_sid: sinkSid,
    });
  }

  let subscriptionSid = restaurant.twilio_event_subscription_sid;
  if (!subscriptionSid && sinkSid) {
    emitDebug('event_stream_subscription_create_requested', {
      ...context,
      restaurant_id: restaurant.id,
      sink_sid: sinkSid,
      twilio_account_suffix: String(twilioAuth?.accountSid || '').slice(-4),
    });
    const subscription = await createEventStreamSubscription({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      description: `Settro A2P Subscription ${restaurant.id.slice(0, 8)}`,
      sinkSid,
      types: A2P_EVENT_TYPES,
      context: withContext(context, { twilio_step: 'create_event_stream_subscription' }),
    });
    subscriptionSid = subscription?.sid;
    emitDebug('event_stream_subscription_created', {
      ...context,
      restaurant_id: restaurant.id,
      subscription_sid: subscriptionSid,
    });
  }

  await updateRestaurant(restaurant.id, {
    twilio_event_sink_sid: sinkSid || restaurant.twilio_event_sink_sid,
    twilio_event_subscription_sid: subscriptionSid || restaurant.twilio_event_subscription_sid,
  });
  emitInfo('event_streams_configured', {
    ...context,
    restaurant_id: restaurant.id,
    twilio_event_sink_sid: sinkSid || restaurant.twilio_event_sink_sid,
    twilio_event_subscription_sid: subscriptionSid || restaurant.twilio_event_subscription_sid,
  });
}

function pickPolicySid(policies, matchers) {
  for (const policy of policies) {
    const name = policyFriendlyName(policy);
    if (!name) continue;
    if (matchers.every((part) => name.includes(part))) {
      return policy?.sid || policy?.Sid || null;
    }
  }
  return null;
}

async function resolveTrustPolicySids(twilioAuth, context = {}) {
  emitDebug('trust_policy_lookup_started', {
    ...context,
    twilio_account_suffix: String(twilioAuth?.accountSid || '').slice(-4),
  });
  if (PROFILE_POLICY_ENV && A2P_POLICY_ENV) {
    emitDebug('trust_policy_env_override', {
      customer_profile_policy_sid: PROFILE_POLICY_ENV,
      a2p_policy_sid: A2P_POLICY_ENV,
    });
    return {
      customerProfilePolicySid: PROFILE_POLICY_ENV,
      a2pPolicySid: A2P_POLICY_ENV,
    };
  }

  const policies = await listPolicies({
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    limit: 500,
    context: withContext(context, { twilio_step: 'list_trust_policies' }),
  });

  const customerProfilePolicySid =
    PROFILE_POLICY_ENV ||
    pickPolicySid(policies, ['customer', 'profile']) ||
    pickPolicySid(policies, ['primary', 'customer']) ||
    null;

  const a2pPolicySid =
    A2P_POLICY_ENV ||
    pickPolicySid(policies, ['a2p']) ||
    pickPolicySid(policies, ['messaging', 'profile']) ||
    null;
  emitDebug('trust_policy_resolved', {
    ...context,
    customer_profile_policy_sid: customerProfilePolicySid,
    a2p_policy_sid: a2pPolicySid,
  });

  if (!customerProfilePolicySid || !a2pPolicySid) {
    throw new Error('Unable to resolve required Trust Hub policy SIDs for customer profile and A2P trust product');
  }

  return { customerProfilePolicySid, a2pPolicySid };
}

function buildPublicWebsiteUrl(restaurant) {
  const base = resolvePublicAppBaseUrl();
  const resolved = buildSubmissionWebsiteUrl(restaurant, { live: false });
  if (resolved) {
    return resolved;
  }
  return `${base}/r/${restaurant.website_slug}`;
}

function buildEndUserValueLookup(restaurant) {
  const websiteUrl = buildPublicWebsiteUrl(restaurant);

  return {
    first_name: restaurant.rep_first_name || null,
    last_name: restaurant.rep_last_name || null,
    email: restaurant.rep_email || null,
    phone_number: restaurant.rep_phone || restaurant.primary_forward_number || null,
    business_name: restaurant.legal_business_name || restaurant.dba_name || restaurant.name || null,
    customer_name: restaurant.legal_business_name || restaurant.dba_name || restaurant.name || null,
    dba_name: restaurant.dba_name || restaurant.legal_business_name || restaurant.name || null,
    business_registration_number: restaurant.ein || null,
    ein: restaurant.ein || null,
    business_type: restaurant.business_type || null,
    business_industry: restaurant.business_industry || 'FOOD_AND_BEVERAGE',
    job_title: restaurant.rep_job_title || null,
    job_position: restaurant.rep_job_position || null,
    website: websiteUrl,
    website_url: websiteUrl,
    address_street: restaurant.street_address || null,
    address_line_1: restaurant.street_address || null,
    address_line_2: restaurant.street_address_2 || null,
    street: restaurant.street_address || null,
    city: restaurant.city || null,
    region: restaurant.state || null,
    state: restaurant.state || null,
    postal_code: restaurant.zip_code || null,
    zip: restaurant.zip_code || null,
    country: 'US',
  };
}

function extractTypeFields(typeRecord) {
  const fields = Array.isArray(typeRecord?.fields) ? typeRecord.fields : [];
  return fields
    .map((field) => String(field?.machine_name || field?.machineName || field?.name || '').toLowerCase().trim())
    .filter(Boolean);
}

function selectEndUserType(endUserTypes, kind) {
  const normalized = endUserTypes
    .map((entry) => ({
      raw: entry,
      machineName: String(entry?.machine_name || entry?.machineName || '').toLowerCase(),
      friendlyName: String(entry?.friendly_name || entry?.friendlyName || '').toLowerCase(),
    }))
    .filter((entry) => entry.machineName || entry.friendlyName);

  if (kind === 'business') {
    return (
      normalized.find((entry) => entry.machineName === 'business') ||
      normalized.find((entry) => entry.machineName.includes('business')) ||
      null
    );
  }

  return (
    normalized.find((entry) => entry.machineName.includes('authorized_representative')) ||
    normalized.find((entry) => entry.machineName.includes('representative')) ||
    normalized.find((entry) => entry.machineName === 'individual') ||
    normalized.find((entry) => entry.machineName.includes('individual')) ||
    null
  );
}

function buildEndUserAttributes(restaurant, typeRecord, kind) {
  const lookup = buildEndUserValueLookup(restaurant);
  const typeFields = extractTypeFields(typeRecord);

  const preferredKeys =
    kind === 'business'
      ? ['business_name', 'dba_name', 'business_registration_number', 'business_type', 'website_url', 'phone_number', 'email', 'address_line_1', 'city', 'state', 'postal_code', 'country']
      : ['first_name', 'last_name', 'email', 'phone_number', 'job_title', 'job_position'];

  const fields = typeFields.length > 0 ? typeFields : preferredKeys;
  const attrs = {};
  for (const field of fields) {
    if (lookup[field] !== undefined && lookup[field] !== null && String(lookup[field]).trim() !== '') {
      attrs[field] = lookup[field];
    }
  }

  return attrs;
}

function statusIsFailure(status) {
  return ['REJECTED', 'FAILED', 'TWILIO_REJECTED', 'NONCOMPLIANT'].includes(normalizedStatus(status));
}

async function createAssignmentIgnoreConflict(assignFn, params, context = {}) {
  try {
    await assignFn({
      ...params,
      context: withContext(context, {
        twilio_step: context.twilio_step || 'create_assignment',
      }),
    });
  } catch (error) {
    if (isTwilioConflict(error)) return;
    throw error;
  }
}

async function createEvaluationBestEffort(createFn, params, context = {}) {
  try {
    await createFn({
      ...params,
      context: withContext(context, {
        twilio_step: context.twilio_step || 'create_evaluation',
      }),
    });
  } catch (error) {
    if (isTwilioConflict(error)) return;
    throw error;
  }
}

async function ensureTrustHubBundles(restaurant, twilioAuth, context = {}) {
  emitDebug('trust_hub_ensure_started', {
    ...context,
    restaurant_id: restaurant.id,
    twilio_account_suffix: String(twilioAuth?.accountSid || '').slice(-4),
  });
  const policies = await resolveTrustPolicySids(twilioAuth, context);
  let customerProfileSid = restaurant.twilio_customer_profile_sid || null;
  let trustProductSid = restaurant.twilio_a2p_profile_bundle_sid || null;

  const endUserTypes = await listEndUserTypes({
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    limit: 500,
    context: withContext(context, { twilio_step: 'list_end_user_types' }),
  });

  const businessType = selectEndUserType(endUserTypes, 'business');
  const representativeType = selectEndUserType(endUserTypes, 'representative');

  let businessEndUserSid = null;
  let representativeEndUserSid = null;

  if (customerProfileSid) {
    emitDebug('trust_hub_customer_profile_fetch', {
      ...context,
      restaurant_id: restaurant.id,
      customer_profile_sid: customerProfileSid,
    });
    try {
      await fetchCustomerProfile({
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        customerProfileSid,
        context: withContext(context, { twilio_step: 'fetch_customer_profile' }),
      });
    } catch (error) {
      if (!isTwilioNotFound(error)) throw error;
      customerProfileSid = null;
    }
  }

  if (!customerProfileSid) {
    emitDebug('trust_hub_customer_profile_create', {
      ...context,
      restaurant_id: restaurant.id,
      policy_sid: policies.customerProfilePolicySid,
    });
    const customerProfile = await createCustomerProfile({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      friendlyName: `${String(restaurant.name || 'Settro Restaurant').slice(0, 48)} Customer Profile`,
      email: restaurant.rep_email || null,
      policySid: policies.customerProfilePolicySid,
      statusCallback: process.env.AGENCY_TRUST_STATUS_CALLBACK_URL || null,
      context: withContext(context, { twilio_step: 'create_customer_profile' }),
    });

    customerProfileSid = requireString(customerProfile?.sid, 'Customer profile SID');
    emitDebug('trust_hub_customer_profile_created', {
      restaurant_id: restaurant.id,
      customer_profile_sid: customerProfileSid,
    });

    if (businessType?.machineName) {
      emitDebug('trust_hub_business_end_user_create', {
        ...context,
        restaurant_id: restaurant.id,
        end_user_type: businessType.machineName,
      });
      const businessEndUser = await createEndUser({
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        friendlyName: `${String(restaurant.name || 'Settro Restaurant').slice(0, 48)} Business`,
        type: businessType.machineName,
        attributes: buildEndUserAttributes(restaurant, businessType.raw, 'business'),
        context: withContext(context, { twilio_step: 'create_business_end_user' }),
      });
      businessEndUserSid = businessEndUser?.sid || null;
    }

    if (representativeType?.machineName) {
      emitDebug('trust_hub_representative_end_user_create', {
        ...context,
        restaurant_id: restaurant.id,
        end_user_type: representativeType.machineName,
      });
      const representativeEndUser = await createEndUser({
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        friendlyName: `${String(restaurant.name || 'Settro Restaurant').slice(0, 48)} Representative`,
        type: representativeType.machineName,
        attributes: buildEndUserAttributes(restaurant, representativeType.raw, 'representative'),
        context: withContext(context, { twilio_step: 'create_representative_end_user' }),
      });
      representativeEndUserSid = representativeEndUser?.sid || null;
    }

    if (businessEndUserSid) {
      emitDebug('trust_hub_business_end_user_assign', {
        ...context,
        restaurant_id: restaurant.id,
        end_user_sid: businessEndUserSid,
      });
      await createAssignmentIgnoreConflict(createCustomerProfileEntityAssignment, {
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        customerProfileSid,
        objectSid: businessEndUserSid,
        context: withContext(context, { twilio_step: 'assign_business_end_user_to_customer_profile' }),
      });
    }

    if (representativeEndUserSid) {
      emitDebug('trust_hub_representative_end_user_assign', {
        ...context,
        restaurant_id: restaurant.id,
        end_user_sid: representativeEndUserSid,
      });
      await createAssignmentIgnoreConflict(createCustomerProfileEntityAssignment, {
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        customerProfileSid,
        objectSid: representativeEndUserSid,
        context: withContext(context, { twilio_step: 'assign_representative_end_user_to_customer_profile' }),
      });
    }
  }

  if (!customerProfileSid) {
    throw new Error('Trust Hub customer profile SID is missing');
  }

  await createEvaluationBestEffort(createCustomerProfileEvaluation, {
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    customerProfileSid,
    policySid: policies.customerProfilePolicySid,
    context: withContext(context, { twilio_step: 'evaluate_customer_profile' }),
  });

  const customerProfileState = await fetchCustomerProfile({
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    customerProfileSid,
    context: withContext(context, { twilio_step: 'fetch_customer_profile_evaluation' }),
  });
  emitDebug('trust_hub_customer_profile_evaluated', {
    restaurant_id: restaurant.id,
    status: customerProfileState?.status || null,
  });

  if (statusIsFailure(customerProfileState?.status)) {
    throw new Error(`Trust Hub customer profile failed validation (${customerProfileState?.status || 'unknown'})`);
  }

  if (!trustProductSid) {
    emitDebug('trust_hub_a2p_profile_create', {
      ...context,
      restaurant_id: restaurant.id,
      policy_sid: policies.a2pPolicySid,
    });
    const trustProduct = await createTrustProduct({
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      friendlyName: `${String(restaurant.name || 'Settro Restaurant').slice(0, 48)} A2P Profile`,
      email: restaurant.rep_email || null,
      policySid: policies.a2pPolicySid,
      statusCallback: process.env.AGENCY_TRUST_STATUS_CALLBACK_URL || null,
      context: withContext(context, { twilio_step: 'create_a2p_profile' }),
    });
    trustProductSid = requireString(trustProduct?.sid, 'A2P trust product SID');
    emitDebug('trust_hub_a2p_profile_created', {
      restaurant_id: restaurant.id,
      trust_product_sid: trustProductSid,
    });
  } else {
    emitDebug('trust_hub_a2p_profile_fetch', {
      ...context,
      restaurant_id: restaurant.id,
      trust_product_sid: trustProductSid,
    });
    try {
      await fetchTrustProduct({
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        trustProductSid,
        context: withContext(context, { twilio_step: 'fetch_a2p_profile' }),
      });
    } catch (error) {
      if (!isTwilioNotFound(error)) throw error;
      emitWarn('trust_hub_a2p_profile_missing', {
        ...context,
        restaurant_id: restaurant.id,
        trust_product_sid: trustProductSid,
      });
      trustProductSid = null;
      const trustProduct = await createTrustProduct({
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        friendlyName: `${String(restaurant.name || 'Settro Restaurant').slice(0, 48)} A2P Profile`,
        email: restaurant.rep_email || null,
        policySid: policies.a2pPolicySid,
        statusCallback: process.env.AGENCY_TRUST_STATUS_CALLBACK_URL || null,
        context: withContext(context, { twilio_step: 'create_a2p_profile_retry' }),
      });
      trustProductSid = requireString(trustProduct?.sid, 'A2P trust product SID');
      emitDebug('trust_hub_a2p_profile_recreated', {
        restaurant_id: restaurant.id,
        trust_product_sid: trustProductSid,
      });
    }
  }

  await createAssignmentIgnoreConflict(createTrustProductEntityAssignment, {
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    trustProductSid,
    objectSid: customerProfileSid,
    context: withContext(context, { twilio_step: 'assign_customer_profile_to_a2p_profile' }),
  });

  if (businessEndUserSid) {
    await createAssignmentIgnoreConflict(createTrustProductEntityAssignment, {
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      trustProductSid,
      objectSid: businessEndUserSid,
      context: withContext(context, { twilio_step: 'assign_business_to_a2p_profile' }),
    });
  }

  if (representativeEndUserSid) {
    await createAssignmentIgnoreConflict(createTrustProductEntityAssignment, {
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      trustProductSid,
      objectSid: representativeEndUserSid,
      context: withContext(context, { twilio_step: 'assign_representative_to_a2p_profile' }),
    });
  }

  await createEvaluationBestEffort(createTrustProductEvaluation, {
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    trustProductSid,
    policySid: policies.a2pPolicySid,
    context: withContext(context, { twilio_step: 'evaluate_a2p_profile' }),
  });

  const trustProductState = await fetchTrustProduct({
    accountSid: twilioAuth.accountSid,
    authToken: twilioAuth.authToken,
    trustProductSid,
    context: withContext(context, { twilio_step: 'fetch_a2p_profile_evaluation' }),
  });
  emitDebug('trust_hub_a2p_profile_evaluated', {
    restaurant_id: restaurant.id,
    status: trustProductState?.status || null,
  });

  if (statusIsFailure(trustProductState?.status)) {
    throw new Error(`Trust Hub A2P profile failed validation (${trustProductState?.status || 'unknown'})`);
  }

  await updateRestaurant(restaurant.id, {
    twilio_customer_profile_sid: customerProfileSid,
    twilio_a2p_profile_bundle_sid: trustProductSid,
  });
  emitInfo('trust_hub_profiles_ready', {
    restaurant_id: restaurant.id,
    customer_profile_sid: customerProfileSid,
    a2p_profile_bundle_sid: trustProductSid,
    customer_profile_status: customerProfileState?.status || null,
    a2p_profile_status: trustProductState?.status || null,
  });

  return {
    customerProfileSid,
    a2pProfileBundleSid: trustProductSid,
    customerProfileStatus: customerProfileState?.status || null,
    a2pProfileStatus: trustProductState?.status || null,
  };
}

function normalizeCampaignIntent(intent) {
  const normalized = String(intent || '').trim().toLowerCase();
  if (normalized === 'marketing') return 'marketing';
  return 'transactional';
}

function deriveCampaignRemediation(errors) {
  const text = String(errors || '').toLowerCase();
  const actions = [];

  if (text.includes('sample')) {
    actions.push('Update message samples to match the selected intent and include explicit STOP/HELP language.');
  }
  if (text.includes('opt') || text.includes('consent') || text.includes('cta')) {
    actions.push('Align website opt-in language, consent checkboxes, and campaign message flow text.');
  }
  if (text.includes('website') || text.includes('privacy') || text.includes('terms')) {
    actions.push('Verify website, privacy policy, and terms URLs are live and match submitted consent copy.');
  }
  if (text.includes('usecase') || text.includes('use case')) {
    actions.push('Use intent-specific campaign type: CUSTOMER_CARE for transactional, MARKETING for promotional.');
  }

  if (actions.length === 0) {
    actions.push('Review carrier rejection details and resubmit with corrected website evidence, consent flow, and samples.');
  }

  return {
    summary: actions.join(' '),
    actions,
  };
}

async function listA2PCampaignRows(restaurantId) {
  if (!COMPLIANCE_V2_ENABLED) return [];
  const result = await query(
    `SELECT *
     FROM restaurant_a2p_campaigns
     WHERE restaurant_id = $1`,
    [restaurantId],
  );
  return result.rows || [];
}

async function upsertA2PCampaignRow(restaurantId, intent, updates = {}, context = {}) {
  if (!COMPLIANCE_V2_ENABLED) return;
  const normalizedIntent = normalizeCampaignIntent(intent);

  await query(
    `INSERT INTO restaurant_a2p_campaigns (
       restaurant_id,
       intent,
       twilio_usa2p_sid,
       twilio_campaign_sid,
       twilio_campaign_status,
       payload_snapshot,
       last_error,
       submitted_at,
       approved_at,
       rejected_at,
       updated_at
     )
     VALUES ($1, $2, $3, $4, COALESCE($5, 'not_started'), $6::jsonb, $7, $8, $9, $10, NOW())
     ON CONFLICT (restaurant_id, intent) DO UPDATE
     SET twilio_usa2p_sid = COALESCE(EXCLUDED.twilio_usa2p_sid, restaurant_a2p_campaigns.twilio_usa2p_sid),
         twilio_campaign_sid = COALESCE(EXCLUDED.twilio_campaign_sid, restaurant_a2p_campaigns.twilio_campaign_sid),
         twilio_campaign_status = COALESCE(EXCLUDED.twilio_campaign_status, restaurant_a2p_campaigns.twilio_campaign_status),
         payload_snapshot = COALESCE(EXCLUDED.payload_snapshot, restaurant_a2p_campaigns.payload_snapshot),
         last_error = COALESCE(EXCLUDED.last_error, restaurant_a2p_campaigns.last_error),
         submitted_at = COALESCE(EXCLUDED.submitted_at, restaurant_a2p_campaigns.submitted_at),
         approved_at = COALESCE(EXCLUDED.approved_at, restaurant_a2p_campaigns.approved_at),
         rejected_at = COALESCE(EXCLUDED.rejected_at, restaurant_a2p_campaigns.rejected_at),
         updated_at = NOW()`,
    [
      restaurantId,
      normalizedIntent,
      updates.twilio_usa2p_sid || null,
      updates.twilio_campaign_sid || null,
      updates.twilio_campaign_status || null,
      updates.payload_snapshot ? JSON.stringify(updates.payload_snapshot) : null,
      updates.last_error || null,
      updates.submitted_at || null,
      updates.approved_at || null,
      updates.rejected_at || null,
    ],
  );

  emitDebug('a2p_campaign_row_upserted', {
    ...context,
    restaurant_id: restaurantId,
    intent: normalizedIntent,
    status: updates.twilio_campaign_status || null,
  });
}

function deriveRestaurantA2PAggregate(campaignStatuses = []) {
  const statuses = campaignStatuses
    .map((value) => normalizedStatus(value))
    .filter(Boolean);

  if (statuses.length === 0) return { a2pStatus: 'submitted', setupStatus: 'waiting_for_approval' };
  if (statuses.some((status) => status === 'FAILED')) {
    return { a2pStatus: 'rejected', setupStatus: 'action_required' };
  }
  if (statuses.every((status) => status === 'VERIFIED')) {
    return { a2pStatus: 'approved', setupStatus: 'waiting_for_number_registration' };
  }
  return { a2pStatus: 'submitted', setupStatus: 'waiting_for_approval' };
}

async function ensureA2PSubmission(restaurant, twilioAuth, messagingServiceSid, context = {}) {
  emitDebug('a2p_submission_started', {
    ...context,
    restaurant_id: restaurant.id,
    twilio_account_suffix: String(twilioAuth?.accountSid || '').slice(-4),
  });
  const autoSubmitEnabled = String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || 'false') === 'true';
  if (!autoSubmitEnabled) {
    const preview = buildSandboxA2PPreview({
      ...restaurant,
      twilio_messaging_service_sid: messagingServiceSid || restaurant.twilio_messaging_service_sid,
      twilio_subaccount_sid: twilioAuth?.accountSid || restaurant.twilio_subaccount_sid,
    });
    const sandboxMessage = sandboxStatusMessage(preview);
    emitWarn('a2p_submission_disabled', {
      ...context,
      restaurant_id: restaurant.id,
      sandbox_ready: preview.ready_to_submit,
      sandbox_blockers: preview.blockers,
    });
    await updateRestaurant(restaurant.id, {
      agency_setup_status: 'waiting_for_data',
      a2p_submission_payload: JSON.stringify(preview),
      agency_last_error: sandboxMessage,
      agency_last_error_at: new Date().toISOString(),
    }, context);
    emitWarn('a2p_submission_paused', {
      ...context,
      restaurant_id: restaurant.id,
      auto_submit_enabled: false,
      sandbox_ready: preview.ready_to_submit,
    });
    return { status: preview.ready_to_submit ? 'sandbox_ready' : 'sandbox_blocked' };
  }

  const liveCampaignProfiles = buildCampaignProfiles(restaurant, { live: true });
  const complianceSnapshot = liveCampaignProfiles.snapshot || getComplianceSnapshotForRestaurant(restaurant, liveCampaignProfiles.websiteUrl);
  const missing = missingA2PFields({
    ...restaurant,
    a2p_compliance_snapshot: complianceSnapshot || restaurant.a2p_compliance_snapshot,
  }, { forSubmission: true });
  if (missing.length > 0) {
    emitWarn('a2p_submission_waiting_for_data', {
      ...context,
      restaurant_id: restaurant.id,
      missing_fields: missing,
    });
    await updateRestaurant(restaurant.id, {
      agency_setup_status: 'waiting_for_data',
      agency_last_error: `Missing required A2P fields: ${missing.join(', ')}`,
      agency_last_error_at: new Date().toISOString(),
    }, context);
    return { status: 'waiting_for_data' };
  }

  const liveWebsiteUrl = buildSubmissionWebsiteUrl(restaurant, { live: true });
  if (!liveWebsiteUrl) {
    const reason = getDomainStatusMessage(restaurant);
    await updateRestaurant(restaurant.id, {
      agency_setup_status: 'action_required',
      agency_last_error: reason,
      agency_last_error_at: new Date().toISOString(),
      domain_last_error: reason,
      domain_last_error_at: new Date().toISOString(),
      domain_purchase_status:
        normalizeDomainStatus(restaurant.domain_purchase_status) === 'not_started'
          ? 'action_required'
          : restaurant.domain_purchase_status,
    }, context);
    emitWarn('a2p_submission_blocked_domain', {
      ...context,
      restaurant_id: restaurant.id,
      reason,
      proposed_domain: buildDomainFromProposal(restaurant),
      custom_domain: normalizeUrl(restaurant.custom_domain),
      vercel_domain_verified: Boolean(restaurant.vercel_domain_verified),
    });
    return { status: 'domain_not_ready' };
  }

  let trustHub;
  try {
    trustHub = await ensureTrustHubBundles(restaurant, twilioAuth, context);
  } catch (error) {
    const msg = String(error?.message || 'Trust Hub setup failed');
    const waitingForData = msg.toLowerCase().includes('missing');
    await updateRestaurant(restaurant.id, {
      agency_setup_status: waitingForData ? 'waiting_for_data' : 'action_required',
      agency_last_error: msg.slice(0, 2000),
      agency_last_error_at: new Date().toISOString(),
    }, context);
    return { status: waitingForData ? 'waiting_for_data' : 'trust_hub_failed' };
  }

  let brandSid = restaurant.twilio_brand_sid || null;
  const customerProfileBundleSid = trustHub.customerProfileSid;
  const a2pProfileBundleSid = trustHub.a2pProfileBundleSid;
  const brandType = deriveBrandType(restaurant);

  if (!brandSid) {
    emitDebug('a2p_brand_create', {
      restaurant_id: restaurant.id,
      customer_profile_bundle_sid: customerProfileBundleSid,
      a2p_profile_bundle_sid: a2pProfileBundleSid,
    });
    const brand = await createBrandRegistration({
      context: withContext(context, { twilio_step: 'create_brand_registration' }),
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      customerProfileBundleSid,
      a2pProfileBundleSid,
      brandType,
      skipAutomaticSecVet: false,
    });

    brandSid = brand?.sid || null;
    if (!brandSid) {
      throw new Error('Brand registration did not return SID');
    }

    await updateRestaurant(restaurant.id, {
      twilio_brand_sid: brandSid,
      a2p_brand_type: brandType,
      a2p_status: 'submitted',
      agency_setup_status: 'waiting_for_approval',
    }, context);
    emitDebug('a2p_brand_created', {
      ...context,
      restaurant_id: restaurant.id,
      brand_sid: brandSid,
    });
  }

  let brandState = null;
  try {
    brandState = await fetchBrandRegistration({
      context: withContext(context, { twilio_step: 'fetch_brand_registration' }),
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      brandSid,
    });
  } catch (error) {
    if (!isTwilioNotFound(error)) throw error;
  }

  if (!brandState) {
    const replacement = await createBrandRegistration({
      context: withContext(context, { twilio_step: 'create_brand_registration_retry' }),
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      customerProfileBundleSid,
      a2pProfileBundleSid,
      brandType,
      skipAutomaticSecVet: false,
    });

    brandSid = replacement?.sid || brandSid;
    await updateRestaurant(restaurant.id, {
      twilio_brand_sid: brandSid,
      a2p_brand_type: brandType,
      a2p_status: 'submitted',
      agency_setup_status: 'waiting_for_approval',
    }, context);

    brandState = await fetchBrandRegistration({
      context: withContext(context, { twilio_step: 'fetch_brand_registration_after_recreate' }),
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      brandSid,
    });
  }

  const brandStatus = normalizedStatus(brandState?.status);
  emitDebug('a2p_brand_status', {
    ...context,
    restaurant_id: restaurant.id,
    brand_sid: brandSid,
    brand_status: brandStatus || null,
  });
  if (brandStatus !== 'APPROVED') {
    await updateRestaurant(restaurant.id, {
      a2p_status: brandStatus === 'FAILED' ? 'rejected' : 'submitted',
      agency_setup_status: brandStatus === 'FAILED' ? 'action_required' : 'waiting_for_approval',
      agency_last_error:
        brandStatus === 'FAILED'
          ? `Brand registration failed: ${(brandState?.failure_reason || brandState?.errors || 'unknown').toString()}`
          : null,
      agency_last_error_at: brandStatus === 'FAILED' ? new Date().toISOString() : null,
    }, context);

    return { status: brandStatus === 'FAILED' ? 'brand_failed' : 'brand_pending' };
  }

  const existingCampaignRows = await listA2PCampaignRows(restaurant.id);
  const rowByIntent = new Map(
    existingCampaignRows.map((row) => [normalizeCampaignIntent(row.intent), row]),
  );
  const campaignStatuses = [];
  const campaignErrors = [];
  let transactionalUsa2pSid = restaurant.twilio_usa2p_sid || null;
  let transactionalCampaignSid = restaurant.twilio_campaign_sid || null;
  const submissionPayload = {
    mode: COMPLIANCE_V2_ENABLED ? 'v2' : 'legacy',
    generated_at: new Date().toISOString(),
    compliance_snapshot: complianceSnapshot || null,
    brand_type: brandType,
    twilio: {
      customer_profile_sid: customerProfileBundleSid,
      a2p_profile_bundle_sid: a2pProfileBundleSid,
      brand_registration_sid: brandSid,
    },
    campaigns: {},
  };

  for (const profile of liveCampaignProfiles.profiles || []) {
    const intent = normalizeCampaignIntent(profile.intent);
    const existingRow = rowByIntent.get(intent);
    let usa2pSid =
      existingRow?.twilio_usa2p_sid
      || (intent === 'transactional' ? restaurant.twilio_usa2p_sid : null);
    let campaignExternalId =
      existingRow?.twilio_campaign_sid
      || (intent === 'transactional' ? restaurant.twilio_campaign_sid : null);
    const payload = {
      ...profile,
      website: liveWebsiteUrl,
    };

    emitDebug('a2p_campaign_payload_ready', {
      ...context,
      restaurant_id: restaurant.id,
      intent,
      usecase: payload.us_app_to_person_usecase,
      message_samples: payload.message_samples?.length || 0,
    });

    if (!usa2pSid) {
      emitDebug('a2p_campaign_create_requested', {
        ...context,
        restaurant_id: restaurant.id,
        intent,
        messaging_service_sid: messagingServiceSid,
        brand_sid: brandSid,
      });
      const campaign = await createUsa2pCampaign({
        context: withContext(context, { twilio_step: `create_usa2p_campaign_${intent}` }),
        accountSid: twilioAuth.accountSid,
        authToken: twilioAuth.authToken,
        messagingServiceSid,
        brandRegistrationSid: brandSid,
        payload,
      });
      usa2pSid = campaign?.sid || null;
      campaignExternalId = campaign?.campaign_id || campaignExternalId;

      await upsertA2PCampaignRow(
        restaurant.id,
        intent,
        {
          twilio_usa2p_sid: usa2pSid,
          twilio_campaign_sid: campaignExternalId,
          twilio_campaign_status: 'SUBMITTED',
          payload_snapshot: payload,
          submitted_at: new Date().toISOString(),
        },
        context,
      );
      emitDebug('a2p_campaign_created', {
        ...context,
        restaurant_id: restaurant.id,
        intent,
        usa2p_sid: usa2pSid,
        campaign_id: campaignExternalId,
      });
    } else {
      await upsertA2PCampaignRow(
        restaurant.id,
        intent,
        {
          payload_snapshot: payload,
        },
        context,
      );
    }

    if (!usa2pSid) {
      throw new Error(`Campaign resource sid is missing for intent=${intent}`);
    }

    const usa2p = await fetchUsa2pCampaign({
      context: withContext(context, { twilio_step: `fetch_usa2p_campaign_${intent}` }),
      accountSid: twilioAuth.accountSid,
      authToken: twilioAuth.authToken,
      messagingServiceSid,
      usa2pSid,
    });

    const campaignStatus = String(usa2p?.campaign_status || '').toUpperCase();
    const resolvedCampaignSid = usa2p?.campaign_id || campaignExternalId;
    campaignStatuses.push(campaignStatus);
    submissionPayload.campaigns[intent] = {
      payload,
      usa2p_sid: usa2p?.sid || usa2pSid,
      campaign_sid: resolvedCampaignSid || null,
      campaign_status: campaignStatus || null,
      errors: usa2p?.errors || null,
    };

    emitDebug('a2p_campaign_status_polled', {
      ...context,
      restaurant_id: restaurant.id,
      intent,
      campaign_sid: usa2pSid,
      campaign_status: campaignStatus,
    });

    if (campaignStatus === 'FAILED') {
      const remediation = deriveCampaignRemediation(JSON.stringify(usa2p?.errors || []));
      campaignErrors.push(`[${intent}] ${remediation.summary}`);
      await upsertA2PCampaignRow(
        restaurant.id,
        intent,
        {
          twilio_usa2p_sid: usa2p?.sid || usa2pSid,
          twilio_campaign_sid: resolvedCampaignSid || null,
          twilio_campaign_status: campaignStatus,
          payload_snapshot: payload,
          last_error: remediation.summary,
          rejected_at: new Date().toISOString(),
        },
        context,
      );
      emitWarn('a2p_campaign_failed', {
        ...context,
        restaurant_id: restaurant.id,
        intent,
        campaign_sid: usa2pSid,
        remediation: remediation.summary,
        campaign_errors: usa2p?.errors || null,
      });
    } else if (campaignStatus === 'VERIFIED') {
      await upsertA2PCampaignRow(
        restaurant.id,
        intent,
        {
          twilio_usa2p_sid: usa2p?.sid || usa2pSid,
          twilio_campaign_sid: resolvedCampaignSid || null,
          twilio_campaign_status: campaignStatus,
          payload_snapshot: payload,
          last_error: null,
          approved_at: new Date().toISOString(),
        },
        context,
      );
    } else {
      await upsertA2PCampaignRow(
        restaurant.id,
        intent,
        {
          twilio_usa2p_sid: usa2p?.sid || usa2pSid,
          twilio_campaign_sid: resolvedCampaignSid || null,
          twilio_campaign_status: campaignStatus || 'SUBMITTED',
          payload_snapshot: payload,
          last_error: null,
        },
        context,
      );
    }

    if (intent === 'transactional') {
      transactionalUsa2pSid = usa2p?.sid || usa2pSid;
      transactionalCampaignSid = resolvedCampaignSid || transactionalCampaignSid;
    }
  }

  const aggregate = deriveRestaurantA2PAggregate(campaignStatuses);
  const nextRestaurantUpdates = {
    twilio_usa2p_sid: transactionalUsa2pSid,
    twilio_campaign_sid: transactionalCampaignSid,
    twilio_brand_sid: brandSid,
    a2p_brand_type: brandType,
    a2p_submission_payload: JSON.stringify(submissionPayload),
    a2p_status: aggregate.a2pStatus,
    agency_setup_status: aggregate.setupStatus,
    agency_last_error: campaignErrors.length > 0 ? campaignErrors.join(' ') : null,
    agency_last_error_at: campaignErrors.length > 0 ? new Date().toISOString() : null,
  };
  if (COMPLIANCE_V2_ENABLED) {
    nextRestaurantUpdates.a2p_compliance_snapshot = JSON.stringify(complianceSnapshot || {});
    nextRestaurantUpdates.a2p_compliance_version = 'v2';
  }

  await updateRestaurant(restaurant.id, nextRestaurantUpdates, context);

  if (aggregate.a2pStatus === 'approved') {
    emitWorkflowEvent('a2p_campaign_verified', {
      ...context,
      restaurant_id: restaurant.id,
      campaign_sid: transactionalUsa2pSid,
      campaign_id: transactionalCampaignSid,
      intents: Object.keys(submissionPayload.campaigns || {}),
    });
    return { status: 'campaign_verified' };
  }

  if (aggregate.a2pStatus === 'rejected') {
    return { status: 'campaign_failed' };
  }

  emitDebug('a2p_campaign_pending', {
    ...context,
    restaurant_id: restaurant.id,
    intents: Object.keys(submissionPayload.campaigns || {}),
    statuses: campaignStatuses,
  });

  return { status: 'campaign_pending' };
}

export async function getSandboxPreviewForRestaurant(restaurantId, context = {}) {
  const autoSubmitEnabled = String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || 'false') === 'true';
  const sandboxEnabled = !autoSubmitEnabled;
  const restaurant = await getRestaurant(restaurantId);
  if (!restaurant) {
    throw new Error('Restaurant not found');
  }

  const preview = buildSandboxA2PPreview(restaurant);
  const savedPayload = parseJsonObject(restaurant.a2p_submission_payload);
  const savedSandboxPreview =
    savedPayload && String(savedPayload.mode || '').toLowerCase() === 'sandbox'
      ? savedPayload
      : null;

  emitDebug('sandbox_preview_generated', {
    ...context,
    restaurant_id: restaurantId,
    sandbox_enabled: sandboxEnabled,
    ready_to_submit: preview.ready_to_submit,
    blocker_count: preview.blockers?.length || 0,
  });

  return {
    restaurant_id: restaurantId,
    sandbox_enabled: sandboxEnabled,
    compliance_v2_enabled: COMPLIANCE_V2_ENABLED,
    auto_submit_enabled: autoSubmitEnabled,
    preview,
    saved_preview: savedSandboxPreview,
  };
}

export async function runSandboxSimulation(restaurantId, context = {}) {
  const autoSubmitEnabled = String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || 'false') === 'true';
  if (autoSubmitEnabled) {
    throw new Error('Sandbox mode is only available when AGENCY_AUTO_SUBMIT_ENABLED=false');
  }

  const restaurant = await getRestaurant(restaurantId);
  if (!restaurant) {
    throw new Error('Restaurant not found');
  }

  const preview = buildSandboxA2PPreview(restaurant);
  const message = sandboxStatusMessage(preview);
  await updateRestaurant(
    restaurantId,
    {
      a2p_submission_payload: JSON.stringify(preview),
      agency_setup_status: 'waiting_for_data',
      agency_last_error: message,
      agency_last_error_at: new Date().toISOString(),
    },
    context,
  );

  emitInfo('sandbox_simulation_completed', {
    ...context,
    restaurant_id: restaurantId,
    sandbox_ready: preview.ready_to_submit,
    blocker_count: preview.blockers?.length || 0,
  });

  return {
    restaurant_id: restaurantId,
    sandbox_enabled: true,
    compliance_v2_enabled: COMPLIANCE_V2_ENABLED,
    auto_submit_enabled: false,
    simulation_saved: true,
    preview,
  };
}

function mapDomainState(restaurant) {
  return {
    restaurant_id: restaurant.id,
    auto_purchase_domain: AUTO_PURCHASE_DOMAIN,
    proposed_domain: restaurant.proposed_domain || null,
    proposed_domain_tld: restaurant.proposed_domain_tld || null,
    proposed_domain_price_usd: restaurant.proposed_domain_price_usd || null,
    domain_purchase_status: restaurant.domain_purchase_status || 'not_started',
    domain_order_id: restaurant.domain_order_id || null,
    domain_order_status: restaurant.domain_order_status || null,
    domain_selected_at: restaurant.domain_selected_at || null,
    domain_purchased_at: restaurant.domain_purchased_at || null,
    custom_domain: normalizeUrl(restaurant.custom_domain),
    vercel_project_id: restaurant.vercel_project_id || null,
    vercel_project_name: restaurant.vercel_project_name || null,
    vercel_deployment_id: restaurant.vercel_deployment_id || null,
    vercel_deployment_url: restaurant.vercel_deployment_url || null,
    vercel_domain_verified: Boolean(restaurant.vercel_domain_verified),
    domain_last_error: restaurant.domain_last_error || null,
    domain_last_error_at: restaurant.domain_last_error_at || null,
    effective_live_a2p_url: buildSubmissionWebsiteUrl(restaurant, { live: true }),
    effective_sandbox_url:
      buildSubmissionWebsiteUrl(restaurant, { live: false }) ||
      buildPublicWebsiteUrl(restaurant),
  };
}

export async function getDomainStateForRestaurant(restaurantId, context = {}) {
  const restaurant = await getRestaurant(restaurantId);
  if (!restaurant) {
    throw new Error('Restaurant not found');
  }
  emitDebug('domain_state_requested', {
    ...context,
    restaurant_id: restaurantId,
    domain_purchase_status: restaurant.domain_purchase_status || 'not_started',
  });
  return mapDomainState(restaurant);
}

export async function recheckDomainForRestaurant(restaurantId, context = {}) {
  const restaurant = await getRestaurant(restaurantId);
  if (!restaurant) {
    throw new Error('Restaurant not found');
  }

  let domainResult;
  try {
    domainResult = await ensureDomainAutomation(restaurant, {
      ...context,
      restaurant_id: restaurantId,
      workflow_step: 'domain_recheck',
    });
  } catch (error) {
    const message = String(error?.message || 'Domain recheck failed').slice(0, 1800);
    await updateRestaurant(
      restaurantId,
      {
        domain_purchase_status: 'action_required',
        domain_last_error: message,
        domain_last_error_at: new Date().toISOString(),
        agency_last_error: message,
        agency_last_error_at: new Date().toISOString(),
        agency_setup_status: 'action_required',
      },
      context,
    );
    emitWarn('domain_recheck_failed', {
      ...context,
      restaurant_id: restaurantId,
      error: message,
    });
    throw error;
  }

  const refreshed = (await getRestaurant(restaurantId)) || restaurant;
  const correlationId = context.correlation_id || newCorrelationId();

  await query(
    `INSERT INTO agency_outbox (event_type, restaurant_id, payload, idempotency_key, status)
     VALUES (
       'restaurant.agency.setup.requested',
       $1::uuid,
       jsonb_build_object('source', 'domain_recheck', 'correlation_id', $2::text),
       'restaurant.agency.setup.requested:' || $1::text || ':domain-recheck:' || $2::text,
       'pending'
     )
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [restaurantId, correlationId],
  );

  return {
    ...mapDomainState(refreshed),
    recheck_result: domainResult?.status || 'unknown',
    workflow_resume_enqueued: true,
  };
}

async function handleSetupRequest(outboxItem, context = {}) {
  const contextBase = {
    ...(buildOutboxContext(outboxItem) || {}),
    ...context,
    correlation_id: context.correlation_id || String(outboxItem?.payload?.correlation_id || newCorrelationId()),
  };
  const workflowStartedAt = Date.now();
  const itemMeta = buildBaseLogMeta(outboxItem.restaurant_id, null, outboxItem.id, contextBase.correlation_id, {
    outbox_event: outboxItem.event_type,
    payload_source: outboxItem?.payload?.source || null,
  });
  emitDebug('setup_request_received', {
    ...itemMeta,
    ...contextBase,
  });

  const restaurant = await getRestaurant(outboxItem.restaurant_id);
  if (!restaurant) {
    emitWarn('setup_request_skipped_missing_restaurant', itemMeta);
    return { status: 'skipped', detail: 'restaurant_missing' };
  }

  if (!restaurant.onboarding_completed || !isGrowthOrScale(restaurant)) {
    emitWarn('setup_request_not_eligible', {
      ...itemMeta,
      onboarding_completed: restaurant.onboarding_completed,
      subscription_plan: restaurant.subscription_plan,
    });
    await updateRestaurant(restaurant.id, {
      agency_setup_status: 'not_eligible',
    }, contextBase);
    return { status: 'skipped', detail: 'not_eligible' };
  }

  emitWorkflowEvent('setup_requested', {
    restaurant_id: restaurant.id,
    outbox_id: outboxItem.id,
    correlation_id: contextBase.correlation_id,
    workflow_event: 'setup_requested',
    subscription_plan: restaurant.subscription_plan,
  });
  emitInfo('setup_request_start', {
    ...itemMeta,
    subscription_plan: restaurant.subscription_plan,
  });

  const workflowRunId = await beginWorkflowRun(restaurant.id, WORKFLOW_KEY_SETUP, contextBase);
  if (!workflowRunId) {
    emitDebug('setup_request_skipped_running', {
      ...itemMeta,
      workflow_run_id: null,
    });
    return { status: 'skipped', detail: 'workflow_already_running' };
  }
  const baseMeta = buildBaseLogMeta(
    restaurant.id,
    workflowRunId,
    outboxItem.id,
    contextBase.correlation_id,
    {
      outbox_event: outboxItem.event_type,
      payload_source: outboxItem?.payload?.source || null,
    },
  );
  const stepContext = withContext(contextBase, { ...baseMeta });

  try {
    await setWorkflowRunStep(workflowRunId, 'queued', stepContext);
    emitWorkflowEvent('step_started', { ...baseMeta, workflow_step: 'queued' });
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'queued',
    });
    emitDebug('setup_request_workflow_started', baseMeta);
    await updateRestaurant(restaurant.id, {
      agency_setup_status: 'queued',
    }, stepContext);

    if (hasManualExistingConfig(restaurant)) {
      emitWarn('setup_request_manual_existing', baseMeta);
      await updateRestaurant(restaurant.id, {
        agency_setup_status: restaurant.a2p_status === 'approved' ? 'approved' : 'manual_existing',
        twilio_number_status: restaurant.a2p_status === 'approved' ? 'active' : (restaurant.twilio_number_status || 'pending'),
      }, stepContext);
      await completeWorkflowRun(workflowRunId, stepContext);
      return { status: 'skipped', detail: 'manual_existing' };
    }

    const forceWebsiteRegeneration = Boolean(outboxItem?.payload?.force);

    await setWorkflowRunStep(workflowRunId, 'twilio_provisioning', withContext(stepContext, { workflow_step: 'twilio_provisioning' }));
    emitWorkflowEvent('step_started', {
      ...baseMeta,
      workflow_step: 'twilio_provisioning',
    });
    const twilioProvisionStart = Date.now();
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'twilio_provisioning',
    });
    const numberState = await ensureSubaccountAndNumber(restaurant, withContext(stepContext, { workflow_step: 'twilio_provisioning' }));
    emitStepTiming(
      'setup_request_step',
      { ...baseMeta, workflow_step: 'twilio_provisioning', twilio_sid: numberState?.twilioAuth?.accountSid || null },
      twilioProvisionStart,
      {
        restaurant_id: restaurant.id,
        number_status: numberState.status || null,
      },
    );
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'twilio_provisioning_done',
      twilio_sid: numberState?.twilioAuth?.accountSid || null,
      number_status: numberState.status || null,
    });
    if (numberState.status === 'action_required') {
      emitWarn('setup_request_action_required_number', baseMeta);
      await completeWorkflowRun(workflowRunId, stepContext);
      return { status: 'action_required', detail: 'number_unavailable' };
    }

    const afterProvision = await getRestaurant(restaurant.id);
    await setWorkflowRunStep(workflowRunId, 'website_generation', withContext(stepContext, { workflow_step: 'website_generation' }));
    emitWorkflowEvent('step_started', {
      ...baseMeta,
      workflow_step: 'website_generation',
    });
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'website_generation',
    });
    const websiteStepStart = Date.now();
    const slug = await ensureWebsite(
      afterProvision || restaurant,
      withContext(stepContext, { workflow_step: 'website_generation' }),
      { forceRegeneration: forceWebsiteRegeneration },
    );
    emitStepTiming(
      'setup_request_step',
      { ...baseMeta, workflow_step: 'website_generation' },
      websiteStepStart,
      {
        restaurant_id: restaurant.id,
        slug,
      },
    );
    await updateRestaurant(
      restaurant.id,
      {
        website_slug: slug,
        agency_setup_status: 'website_generated',
      },
      withContext(stepContext, { workflow_step: 'website_generation' }),
    );

    const afterWebsite = await getRestaurant(restaurant.id);
    await setWorkflowRunStep(
      workflowRunId,
      'domain_automation',
      withContext(stepContext, { workflow_step: 'domain_automation' }),
    );
    emitWorkflowEvent('step_started', {
      ...baseMeta,
      workflow_step: 'domain_automation',
    });
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'domain_automation',
    });
    const domainStageStart = Date.now();
    const domainState = await ensureDomainAutomation(
      afterWebsite || { ...restaurant, website_slug: slug },
      withContext(stepContext, { workflow_step: 'domain_automation' }),
    );
    emitStepTiming(
      'setup_request_step',
      { ...baseMeta, workflow_step: 'domain_automation' },
      domainStageStart,
      {
        restaurant_id: restaurant.id,
        domain_status: domainState?.status || null,
        proposed_domain: domainState?.proposed_domain || null,
      },
    );
    if (domainState?.status === 'action_required') {
      await completeWorkflowRun(workflowRunId, stepContext);
      return { status: 'action_required', detail: 'domain_setup_failed' };
    }
    const afterDomain = await getRestaurant(restaurant.id);
    const eventStreamStart = Date.now();
    await setWorkflowRunStep(
      workflowRunId,
      'event_stream_configuration',
      withContext(stepContext, { workflow_step: 'event_stream_configuration' }),
    );
    emitWorkflowEvent('step_started', {
      ...baseMeta,
      workflow_step: 'event_stream_configuration',
      twilio_sid: numberState?.twilioAuth?.accountSid || null,
    });
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'event_stream_configuration',
      twilio_sid: numberState?.twilioAuth?.accountSid || null,
    });
    await ensureEventStreams(afterDomain || restaurant, numberState.twilioAuth, withContext(stepContext, { workflow_step: 'event_stream_configuration', twilio_sid: numberState?.twilioAuth?.accountSid || null }));
    emitStepTiming(
      'setup_request_step',
      {
        ...baseMeta,
        workflow_step: 'event_stream_configuration',
        twilio_sid: numberState?.twilioAuth?.accountSid || null,
      },
      eventStreamStart,
      {
        restaurant_id: restaurant.id,
      },
    );

    const beforeA2P = await getRestaurant(restaurant.id);
    const a2pStart = Date.now();
    await setWorkflowRunStep(workflowRunId, 'a2p_submission', withContext(stepContext, { workflow_step: 'a2p_submission' }));
    emitWorkflowEvent('step_started', {
      ...baseMeta,
      workflow_step: 'a2p_submission',
      twilio_sid: numberState?.twilioAuth?.accountSid || null,
    });
    emitInfo('setup_request_step', {
      ...baseMeta,
      workflow_step: 'a2p_submission',
      twilio_sid: numberState?.twilioAuth?.accountSid || null,
    });
    const a2p = await ensureA2PSubmission(
      beforeA2P || { ...restaurant, website_slug: slug },
      numberState.twilioAuth,
      numberState.messagingServiceSid,
      withContext(stepContext, { workflow_step: 'a2p_submission', twilio_sid: numberState?.twilioAuth?.accountSid || null }),
    );
    emitStepTiming(
      'setup_request_step',
      {
        ...baseMeta,
        workflow_step: 'a2p_submission',
        twilio_sid: numberState?.twilioAuth?.accountSid || null,
      },
      a2pStart,
      {
        a2p_status: a2p?.status || null,
        restaurant_id: restaurant.id,
      },
    );

    if (a2p.status === 'campaign_verified') {
      await updateRestaurant(restaurant.id, {
        agency_setup_status: 'waiting_for_number_registration',
        twilio_number_status: 'pending',
      }, stepContext);
    }

    await completeWorkflowRun(workflowRunId, stepContext);
    emitWorkflowEvent('setup_completed', {
      ...baseMeta,
      outbox_id: outboxItem.id,
      result: a2p?.status || null,
    });
    emitInfo('setup_request_completed', {
      ...baseMeta,
      outbox_id: outboxItem.id,
      result: a2p?.status || null,
      duration_ms: Date.now() - workflowStartedAt,
    });
    return { status: 'ok', detail: a2p.status };
  } catch (error) {
    emitError('setup_request_failed', error, baseMeta);
    await failWorkflowRun(workflowRunId, error?.message || 'setup_failed', stepContext);
    emitWorkflowEvent('setup_failed', {
      ...baseMeta,
      outbox_id: outboxItem.id,
      error: error?.message || 'setup_failed',
    });
    emitWarn('setup_request_failed', {
      ...baseMeta,
      outbox_id: outboxItem.id,
      error: error?.message || 'setup_failed',
    });
    emitStepTiming('setup_request_failed', {
      ...baseMeta,
      outbox_id: outboxItem.id,
      restaurant_id: restaurant?.id || null,
    }, workflowStartedAt, { error: error?.message || 'setup_failed' });
    throw error;
  }
}

async function markOutboxProcessed(id, context = {}) {
  emitInfo('outbox_mark_processed', {
    ...context,
    outbox_id: id,
  });
  const result = await query(
    `UPDATE agency_outbox
     SET status = 'processed',
         processed_at = NOW(),
         updated_at = NOW(),
         last_error = NULL
     WHERE id = $1`,
    [id],
  );
  emitDebug('outbox_mark_processed_result', {
    ...context,
    outbox_id: id,
    updated: result.rowCount || 0,
  });
}

async function markOutboxFailed(item, error, context = {}) {
  emitWarn('outbox_mark_failed', {
    ...context,
    outbox_id: item.id,
    restaurant_id: item.restaurant_id || null,
    attempt_count: item.attempt_count || 0,
    error: error?.message || 'unknown',
  });
  const nextAttempts = (item.attempt_count || 0);
  const isDead = nextAttempts >= MAX_ATTEMPTS;
  const delayMinutes = Math.min(60, Math.max(1, 2 ** Math.min(nextAttempts, 6)));

  await query(
    `UPDATE agency_outbox
     SET status = $2,
         updated_at = NOW(),
         not_before = CASE WHEN $2 = 'dead_letter' THEN not_before ELSE NOW() + ($3 || ' minutes')::interval END,
         last_error = $4
     WHERE id = $1`,
    [
      item.id,
      isDead ? 'dead_letter' : 'failed',
      String(delayMinutes),
      (error?.message || 'Unknown error').slice(0, 4000),
    ],
  );
  emitDebug('outbox_mark_failed_result', {
    ...context,
    outbox_id: item.id,
    next_status: isDead ? 'dead_letter' : 'failed',
    attempt_count: item.attempt_count || 0,
    delay_minutes: isDead ? null : delayMinutes,
  });

  if (item.restaurant_id) {
    await setActionRequired(item.restaurant_id, (error?.message || 'Agency workflow failed').slice(0, 2000), {}, context);
  }

  emitWorkflowEvent('outbox_failed', {
    ...context,
    outbox_id: item.id,
    restaurant_id: item.restaurant_id || null,
    error: error?.message || 'unknown',
  });
}

export async function claimOutboxItems(limit = 5) {
  const normalizedLimit = Math.max(1, Math.min(50, limit));
  emitDebug('outbox_claim_requested', {
    limit: normalizedLimit,
    stale_processing_minutes: STALE_PROCESSING_MINUTES,
  });
  return withTransaction(async (client) => {
    const result = await client.query(
      `WITH picked AS (
         SELECT id
         FROM agency_outbox
         WHERE (
           (status IN ('pending', 'failed') AND not_before <= NOW())
           OR (
             status = 'processing'
             AND updated_at <= NOW() - (($2::text || ' minutes')::interval)
           )
         )
         ORDER BY created_at
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       UPDATE agency_outbox o
       SET status = 'processing',
           attempt_count = o.attempt_count + 1,
           updated_at = NOW()
         FROM picked
         WHERE o.id = picked.id
         RETURNING o.*`,
      [normalizedLimit, String(STALE_PROCESSING_MINUTES)],
    );
    emitDebug('outbox_claim_result', { claimed: result.rows.length });
    emitInfo('outbox_claim_result', { claimed: result.rows.length });

    return result.rows;
  });
}

export async function processOutboxBatch(limit = 5, context = {}) {
  const batchStart = Date.now();
  const normalizedLimit = Math.max(1, Math.min(50, Number(limit) || 0));
  const batchContext = { ...context };
  emitInfo('outbox_batch_start', {
    ...batchContext,
    requested_limit: normalizedLimit,
  });

  const items = await claimOutboxItems(normalizedLimit);
  emitDebug('outbox_batch_processing', {
    ...batchContext,
    count: items.length,
  });
  emitInfo('outbox_batch_claimed', {
    ...batchContext,
    count: items.length,
    duration_ms: Date.now() - batchStart,
  });
  const results = [];

  for (const item of items) {
    const itemContext = buildOutboxContext(item);
    const itemMeta = buildBaseLogMeta(item.restaurant_id, null, item.id, itemContext.correlation_id || null, {
      event_type: item.event_type,
      attempt_count: item.attempt_count || 0,
    });
    emitDebug('outbox_item_processing', itemMeta);
    emitInfo('outbox_item_processing', itemMeta);
    try {
      if (item.event_type === 'restaurant.agency.setup.requested') {
        const result = await handleSetupRequest(item, {
          ...batchContext,
          ...itemContext,
        });
        await markOutboxProcessed(item.id, { ...batchContext, ...itemContext });
        results.push({ id: item.id, ok: true, result });
      } else {
        emitWarn('outbox_item_unhandled', {
          ...itemMeta,
          event_type: item.event_type,
        });
        await markOutboxProcessed(item.id, { ...batchContext, ...itemContext });
        results.push({ id: item.id, ok: true, result: { status: 'skipped', detail: 'unhandled_event' } });
      }
    } catch (error) {
      emitWarn('outbox_item_failed_local', {
        ...itemMeta,
        error: error?.message || 'unknown',
      });
      emitError('outbox_item_failed', error, itemMeta);
      await markOutboxFailed(item, error, { ...batchContext, ...itemContext });
      results.push({ id: item.id, ok: false, error: error.message });
    }
  }
  const successCount = results.filter((entry) => entry?.ok).length;
  const failedCount = results.length - successCount;
  emitInfo('outbox_batch_finished', {
    ...batchContext,
    requested_limit: normalizedLimit,
    processed_count: results.length,
    processed_success: successCount,
    processed_failed: failedCount,
    duration_ms: Date.now() - batchStart,
  });
  return results;
}

export async function enqueueBackfill({ force = false } = {}) {
  emitInfo('backfill_enqueue_request', {
    force,
    backfill_enabled: BACKFILL_ENABLED,
  });
  emitDebug('backfill_enqueued_start', {
    force,
  });
  if (!BACKFILL_ENABLED) {
    emitWarn('backfill_enqueued_disabled', {
      reason: 'AGENCY_BACKFILL_ENABLED false',
    });
    return { inserted: 0, skipped: true, reason: 'backfill_disabled' };
  }

  const suffix = force ? `:${Date.now()}` : '';
  const requestId = newCorrelationId();

  const result = await query(
    `INSERT INTO agency_outbox (event_type, restaurant_id, payload, idempotency_key, status)
     SELECT
       'restaurant.agency.setup.requested',
       r.id,
       jsonb_build_object('source', 'backfill', 'force', $1, 'correlation_id', $3, 'request_id', $3),
       'restaurant.agency.setup.requested:' || r.id::text || $2 || '-' || r.id::text,
       'pending'
     FROM restaurants r
     WHERE r.onboarding_completed IS TRUE
       AND COALESCE(r.subscription_plan, '') IN ('growth', 'scale')
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [force, suffix, requestId],
  );

  emitDebug('backfill_enqueued_completed', {
    inserted: result.rowCount || 0,
    force,
    correlation_id: requestId,
  });
  emitInfo('backfill_enqueued_completed', {
    inserted: result.rowCount || 0,
    force,
    correlation_id: requestId,
  });

  return { inserted: result.rowCount || 0 };
}

export async function enqueueBrokenWebsiteRebuilds({ force = false } = {}) {
  const suffix = force ? `:${Date.now()}` : '';
  const requestId = newCorrelationId();

  const result = await query(
    `INSERT INTO agency_outbox (event_type, restaurant_id, payload, idempotency_key, status)
     SELECT
       'restaurant.agency.setup.requested',
       r.id,
       jsonb_build_object('source', 'website_rebuild', 'force', $1, 'correlation_id', $3, 'request_id', $3),
       'restaurant.agency.setup.requested:' || r.id::text || ':website_rebuild_v2' || $2,
       'pending'
     FROM restaurants r
     WHERE r.onboarding_completed IS TRUE
       AND COALESCE(r.subscription_plan, '') IN ('growth', 'scale')
       AND (
         COALESCE(r.generated_website_html, '') LIKE '%{{#if%'
         OR COALESCE(r.generated_website_html, '') LIKE '%{{/if}}%'
         OR COALESCE(r.generated_website_html, '') LIKE '%{{%'
         OR COALESCE(r.generated_website_html, '') NOT LIKE '%<style%'
         OR COALESCE(r.generated_privacy_policy, '') LIKE '%{{%'
         OR COALESCE(r.generated_terms, '') LIKE '%{{%'
         OR COALESCE(r.generated_about, '') LIKE '%{{%'
         OR COALESCE(r.generated_contact, '') LIKE '%{{%'
         OR COALESCE(r.generated_menu, '') LIKE '%{{%'
       )
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [force, suffix, requestId],
  );

  emitInfo('website_rebuild_enqueued_completed', {
    inserted: result.rowCount || 0,
    force,
    correlation_id: requestId,
  });

  return { inserted: result.rowCount || 0 };
}

async function setCampaignApprovedByCampaignSid(campaignSid, extra = {}, context = {}) {
  if (!campaignSid) return;
  emitDebug('campaign_approval_update', {
    ...context,
    campaign_sid: campaignSid,
    action: 'approved',
    ...extra,
  });
  if (COMPLIANCE_V2_ENABLED) {
    const updated = await query(
      `UPDATE restaurant_a2p_campaigns
       SET twilio_campaign_status = 'VERIFIED',
           approved_at = COALESCE(approved_at, NOW()),
           last_error = NULL,
           updated_at = NOW()
       WHERE twilio_campaign_sid = $1
          OR twilio_usa2p_sid = $1
       RETURNING restaurant_id`,
      [campaignSid],
    );

    const restaurantIds = [...new Set((updated.rows || []).map((row) => row.restaurant_id).filter(Boolean))];
    for (const restaurantId of restaurantIds) {
      const campaigns = await query(
        `SELECT intent, twilio_campaign_status, twilio_campaign_sid, twilio_usa2p_sid
         FROM restaurant_a2p_campaigns
         WHERE restaurant_id = $1`,
        [restaurantId],
      );
      const aggregate = deriveRestaurantA2PAggregate(
        (campaigns.rows || []).map((row) => row.twilio_campaign_status),
      );
      const transactional = (campaigns.rows || []).find((row) => normalizeCampaignIntent(row.intent) === 'transactional');
      await query(
        `UPDATE restaurants
         SET a2p_status = $2,
             agency_setup_status = CASE
               WHEN $2 = 'approved' AND twilio_number_status = 'active' THEN 'approved'
               ELSE $3
             END,
             twilio_campaign_sid = COALESCE($4, twilio_campaign_sid),
             twilio_usa2p_sid = COALESCE($5, twilio_usa2p_sid),
             agency_last_error = NULL,
             agency_last_error_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [
          restaurantId,
          aggregate.a2pStatus,
          aggregate.setupStatus,
          transactional?.twilio_campaign_sid || null,
          transactional?.twilio_usa2p_sid || null,
        ],
      );
    }
    return;
  }

  await query(
    `UPDATE restaurants
     SET a2p_status = 'approved',
         agency_setup_status = CASE WHEN twilio_number_status = 'active' THEN 'approved' ELSE 'waiting_for_number_registration' END,
         twilio_campaign_sid = COALESCE(twilio_campaign_sid, $1),
         agency_last_error = NULL,
         agency_last_error_at = NULL,
         updated_at = NOW()
     WHERE twilio_campaign_sid = $1`,
    [campaignSid],
  );
}

async function setCampaignFailedByCampaignSid(campaignSid, message, context = {}) {
  if (!campaignSid) return;
  emitWarn('campaign_approval_update', {
    ...context,
    campaign_sid: campaignSid,
    action: 'rejected',
  });
  if (COMPLIANCE_V2_ENABLED) {
    const updated = await query(
      `UPDATE restaurant_a2p_campaigns
       SET twilio_campaign_status = 'FAILED',
           last_error = $2,
           rejected_at = COALESCE(rejected_at, NOW()),
           updated_at = NOW()
       WHERE twilio_campaign_sid = $1
          OR twilio_usa2p_sid = $1
       RETURNING restaurant_id`,
      [campaignSid, message.slice(0, 2000)],
    );

    const restaurantIds = [...new Set((updated.rows || []).map((row) => row.restaurant_id).filter(Boolean))];
    for (const restaurantId of restaurantIds) {
      const campaigns = await query(
        `SELECT twilio_campaign_status
         FROM restaurant_a2p_campaigns
         WHERE restaurant_id = $1`,
        [restaurantId],
      );
      const aggregate = deriveRestaurantA2PAggregate(
        (campaigns.rows || []).map((row) => row.twilio_campaign_status),
      );
      await query(
        `UPDATE restaurants
         SET a2p_status = $2,
             agency_setup_status = $3,
             agency_last_error = $4,
             agency_last_error_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [restaurantId, aggregate.a2pStatus, aggregate.setupStatus, message.slice(0, 2000)],
      );
    }
    return;
  }

  await query(
    `UPDATE restaurants
     SET a2p_status = 'rejected',
         agency_setup_status = 'action_required',
         agency_last_error = $2,
         agency_last_error_at = NOW(),
         updated_at = NOW()
     WHERE twilio_campaign_sid = $1`,
    [campaignSid, message.slice(0, 2000)],
  );
}

async function setNumberRegistrationBySubaccount(accountSid, phoneNumber, ok, message = null, context = {}) {
  if (!accountSid) return;
  emitDebug('number_registration_update', {
    ...context,
    account_sid_suffix: String(accountSid).slice(-4),
    phone_number: phoneNumber || null,
    approved: ok,
  });
  await query(
    `UPDATE restaurants
     SET twilio_number_status = $2,
         agency_setup_status = CASE
           WHEN $2 = 'active' AND a2p_status = 'approved' THEN 'approved'
           WHEN $2 = 'active' THEN agency_setup_status
           ELSE 'action_required'
         END,
         agency_last_error = CASE WHEN $2 = 'active' THEN NULL ELSE COALESCE($4, agency_last_error) END,
         agency_last_error_at = CASE WHEN $2 = 'active' THEN NULL ELSE NOW() END,
         twilio_number = COALESCE(twilio_number, $3),
         updated_at = NOW()
     WHERE twilio_subaccount_sid = $1`,
    [accountSid, ok ? 'active' : 'failed', phoneNumber || null, message],
  );
}

export async function processTwilioEventEnvelope(payload, context = {}) {
  const envelopeContext = {
    ...(context || {}),
    correlation_id: context.correlation_id || newCorrelationId(),
  };
  emitDebug('twilio_event_envelope_received', {
    ...envelopeContext,
    event_count: Array.isArray(payload) ? payload.length : 1,
  });
  const events = Array.isArray(payload) ? payload : [payload];

  for (const event of events) {
    const eventContext = {
      ...envelopeContext,
      event_type: String(event?.type || '').toLowerCase(),
      twilio_campaign_sid: event?.data?.campaignsid || event?.data?.campaignSid || event?.data?.externalcampaignid || null,
      twilio_account_sid: event?.data?.accountsid || event?.data?.accountSid || null,
      twilio_phone: event?.data?.phonenumber || event?.data?.phoneNumber || null,
    };
    emitDebug('twilio_event_loop_start', {
      ...eventContext,
      raw_event_type: String(event?.type || null),
      has_data: Boolean(event?.data),
    });

    const type = String(event?.type || '').toLowerCase();
    const data = event?.data || {};
    const eventMeta = {
      event_type: type,
      twilio_campaign_sid: data.campaignsid || data.campaignSid || data.externalcampaignid || null,
      twilio_account_sid: data.accountsid || data.accountSid || null,
      twilio_phone: data.phonenumber || data.phoneNumber || null,
    };
    emitDebug('twilio_event_processing', {
      ...eventContext,
      ...eventMeta,
    });

    if (type.includes('campaign-registration.campaign-approved')) {
      await setCampaignApprovedByCampaignSid(data.campaignsid || data.campaignSid || data.externalcampaignid || null, {}, eventContext);
      emitWorkflowEvent('campaign_approved_event_processed', eventContext);
      continue;
    }

    if (type.includes('campaign-registration.campaign-failure')) {
      await setCampaignFailedByCampaignSid(
        data.campaignsid || data.campaignSid || data.externalcampaignid || data.sid || null,
        `Campaign registration failure: ${JSON.stringify(data).slice(0, 1200)}`,
        eventContext,
      );
      emitWorkflowEvent('campaign_failed_event_processed', eventContext);
      continue;
    }

    if (type.includes('number-registration.successful')) {
      emitWorkflowEvent('number_success_event_processed', eventContext);
      await setNumberRegistrationBySubaccount(
        data.accountsid || data.accountSid || null,
        data.phonenumber || data.phoneNumber || null,
        true,
        null,
        eventContext,
      );
      continue;
    }

    if (type.includes('number-registration.failed')) {
      emitWorkflowEvent('number_failed_event_processed', eventContext);
      await setNumberRegistrationBySubaccount(
        data.accountsid || data.accountSid || null,
        data.phonenumber || data.phoneNumber || null,
        false,
        `Number registration failed: ${data.failureReason || 'unknown'}`,
        eventContext,
      );
      continue;
    }

    emitWarn('twilio_event_unhandled', eventContext);
  }
}

export async function reconcilePendingApprovals(limit = MAX_APPROVAL_RECONCILE_BATCH, context = {}) {
  const reconcileContext = {
    ...context,
    correlation_id: context.correlation_id || newCorrelationId(),
  };
  emitDebug('approval_reconcile_requested', {
    ...reconcileContext,
    limit,
  });
  const result = await query(
    `SELECT id,
            twilio_subaccount_sid,
            twilio_subaccount_auth_token_enc,
            twilio_messaging_service_sid,
            twilio_brand_sid,
            twilio_usa2p_sid,
            twilio_number_status,
            a2p_status
     FROM restaurants
     WHERE onboarding_completed IS TRUE
       AND COALESCE(subscription_plan, '') IN ('growth', 'scale')
       AND twilio_subaccount_sid IS NOT NULL
       AND twilio_subaccount_auth_token_enc IS NOT NULL
       AND (
         agency_setup_status IN ('waiting_for_approval', 'waiting_for_number_registration')
         OR a2p_status IN ('submitted', 'approved')
       )
     ORDER BY updated_at ASC
     LIMIT $1`,
    [Math.max(1, Math.min(200, limit))],
  );

  const rows = result.rows || [];
  emitDebug('approval_reconcile_scanned', {
    candidate_count: rows.length,
  });
  const outcomes = [];

  for (const restaurant of rows) {
    try {
      const authToken = decryptString(restaurant.twilio_subaccount_auth_token_enc);
      const twilioAuth = {
        accountSid: restaurant.twilio_subaccount_sid,
        authToken,
      };
      const restaurantContext = withContext(reconcileContext, { restaurant_id: restaurant.id });

      let brandStatus = null;
      if (restaurant.twilio_brand_sid) {
        try {
          const brand = await fetchBrandRegistration({
            context: withContext(restaurantContext, { twilio_step: 'fetch_brand_for_reconcile' }),
            accountSid: twilioAuth.accountSid,
            authToken: twilioAuth.authToken,
            brandSid: restaurant.twilio_brand_sid,
          });
          brandStatus = normalizedStatus(brand?.status);
        } catch (error) {
          if (!isTwilioNotFound(error)) throw error;
        }
      }

      if (brandStatus === 'FAILED') {
        emitWarn('approval_reconcile_brand_failed', restaurantContext);
        await updateRestaurant(restaurant.id, {
          a2p_status: 'rejected',
          agency_setup_status: 'action_required',
          agency_last_error: 'Brand registration failed during approval reconciliation',
          agency_last_error_at: new Date().toISOString(),
        }, restaurantContext);
        outcomes.push({ id: restaurant.id, status: 'brand_failed' });
        continue;
      }

      const campaignRows = COMPLIANCE_V2_ENABLED
        ? await listA2PCampaignRows(restaurant.id)
        : [{
            intent: 'transactional',
            twilio_usa2p_sid: restaurant.twilio_usa2p_sid,
            twilio_campaign_sid: restaurant.twilio_campaign_sid,
          }];
      const rowsWithCampaign = campaignRows.filter((row) => row?.twilio_usa2p_sid);

      if (!restaurant.twilio_messaging_service_sid || rowsWithCampaign.length === 0) {
        emitWarn('approval_reconcile_missing_refs', restaurantContext);
        outcomes.push({ id: restaurant.id, status: 'missing_campaign_refs' });
        continue;
      }

      const campaignStatuses = [];
      const campaignFailureMessages = [];
      let transactionalCampaignSid = restaurant.twilio_campaign_sid || null;
      let transactionalUsa2pSid = restaurant.twilio_usa2p_sid || null;

      for (const campaignRow of rowsWithCampaign) {
        const intent = normalizeCampaignIntent(campaignRow.intent);
        let campaignStatus = null;
        try {
          const usa2p = await fetchUsa2pCampaign({
            context: withContext(restaurantContext, { twilio_step: `fetch_usa2p_campaign_reconcile_${intent}` }),
            accountSid: twilioAuth.accountSid,
            authToken: twilioAuth.authToken,
            messagingServiceSid: restaurant.twilio_messaging_service_sid,
            usa2pSid: campaignRow.twilio_usa2p_sid,
          });
          campaignStatus = normalizedStatus(usa2p?.campaign_status) || 'SUBMITTED';
          campaignStatuses.push(campaignStatus);

          if (intent === 'transactional') {
            transactionalCampaignSid = usa2p?.campaign_id || campaignRow.twilio_campaign_sid || transactionalCampaignSid;
            transactionalUsa2pSid = usa2p?.sid || campaignRow.twilio_usa2p_sid || transactionalUsa2pSid;
          }

          if (COMPLIANCE_V2_ENABLED) {
            await upsertA2PCampaignRow(
              restaurant.id,
              intent,
              {
                twilio_usa2p_sid: usa2p?.sid || campaignRow.twilio_usa2p_sid,
                twilio_campaign_sid: usa2p?.campaign_id || campaignRow.twilio_campaign_sid,
                twilio_campaign_status: campaignStatus,
                payload_snapshot: campaignRow.payload_snapshot || null,
                last_error: campaignStatus === 'FAILED'
                  ? deriveCampaignRemediation(JSON.stringify(usa2p?.errors || [])).summary
                  : null,
                approved_at: campaignStatus === 'VERIFIED' ? new Date().toISOString() : null,
                rejected_at: campaignStatus === 'FAILED' ? new Date().toISOString() : null,
              },
              restaurantContext,
            );
          }

          if (campaignStatus === 'FAILED') {
            campaignFailureMessages.push(
              `[${intent}] ${deriveCampaignRemediation(JSON.stringify(usa2p?.errors || [])).summary}`,
            );
          }
        } catch (error) {
          if (!isTwilioNotFound(error)) throw error;
        }
      }

      const aggregate = deriveRestaurantA2PAggregate(campaignStatuses);
      await updateRestaurant(
        restaurant.id,
        {
          a2p_status: aggregate.a2pStatus,
          agency_setup_status:
            aggregate.a2pStatus === 'approved' && restaurant.twilio_number_status === 'active'
              ? 'approved'
              : aggregate.setupStatus,
          twilio_campaign_sid: transactionalCampaignSid || restaurant.twilio_campaign_sid || null,
          twilio_usa2p_sid: transactionalUsa2pSid || restaurant.twilio_usa2p_sid || null,
          agency_last_error: campaignFailureMessages.length > 0 ? campaignFailureMessages.join(' ') : null,
          agency_last_error_at: campaignFailureMessages.length > 0 ? new Date().toISOString() : null,
        },
        restaurantContext,
      );
      emitDebug('approval_reconcile_campaign_state', {
        ...restaurantContext,
        campaign_statuses: campaignStatuses,
        aggregate_status: aggregate.a2pStatus,
      });
      outcomes.push({
        id: restaurant.id,
        status:
          aggregate.a2pStatus === 'approved'
            ? 'campaign_verified'
            : aggregate.a2pStatus === 'rejected'
              ? 'campaign_failed'
              : 'pending',
      });
    } catch (error) {
      const restaurantContext = withContext(reconcileContext, { restaurant_id: restaurant.id });
      emitError('approval_reconcile_failed', error, restaurantContext);
      await updateRestaurant(restaurant.id, {
        agency_setup_status: 'action_required',
        agency_last_error: `Approval reconciliation failed: ${(error?.message || 'unknown').slice(0, 1800)}`,
        agency_last_error_at: new Date().toISOString(),
      }, restaurantContext);
      outcomes.push({ id: restaurant.id, status: 'error', error: error?.message || 'unknown' });
    }
  }

  return {
    checked: rows.length,
    outcomes,
  };
}

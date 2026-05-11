import logger from './logger.js';

const API_2010 = 'https://api.twilio.com/2010-04-01';
const MESSAGING_API = 'https://messaging.twilio.com/v1';
const EVENTS_API = 'https://events.twilio.com/v1';
const TRUSTHUB_API = 'https://trusthub.twilio.com/v1';

function twilioAccountSuffix(accountSid) {
  const sid = String(accountSid || '');
  return sid.length > 6 ? sid.slice(-4) : sid;
}

function withAuthHeader(accountSid, authToken) {
  const token = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  return `Basic ${token}`;
}

async function twilioRequest({
  baseUrl,
  path,
  accountSid,
  authToken,
  method = 'GET',
  form = null,
  json = null,
  query = null,
  correlationId = null,
  context = {},
}) {
  const url = new URL(`${baseUrl}${path}`);
  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }

  const headers = {
    Authorization: withAuthHeader(accountSid, authToken),
  };

  const init = { method, headers };

  if (form && typeof form === 'object') {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(form)) {
      if (value === undefined || value === null || value === '') continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') {
            body.append(key, JSON.stringify(item));
          } else {
            body.append(key, String(item));
          }
        }
      } else if (typeof value === 'object') {
        body.append(key, JSON.stringify(value));
      } else {
        body.append(key, String(value));
      }
    }
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = body.toString();
  }

  if (json && typeof json === 'object') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(json);
  }

  const requestStart = Date.now();
  const formKeys = form && typeof form === 'object' ? Object.keys(form).slice(0, 30) : [];
  const queryKeys = query && typeof query === 'object' ? Object.keys(query).slice(0, 30) : [];
  const jsonKeys = json && typeof json === 'object' ? Object.keys(json).slice(0, 30) : [];
  logger.info('twilio_request_start', {
    correlation_id: correlationId,
    twilio_step: context.step || 'request',
    method,
    base: baseUrl,
    path,
    account_sid_suffix: twilioAccountSuffix(accountSid),
    query_fields: queryKeys,
    has_form: Boolean(form),
    has_json: Boolean(json),
    form_fields: formKeys,
    json_fields: jsonKeys,
    request_payload_size: json
      ? Buffer.byteLength(JSON.stringify(json), 'utf8')
      : form
        ? Buffer.byteLength(new URLSearchParams(form).toString(), 'utf8')
        : 0,
    ...context,
  });

  const response = await fetch(url.toString(), init);
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!response.ok) {
    const message =
      (parsed && typeof parsed === 'object' && (parsed.message || parsed.detail || parsed.error)) ||
      `Twilio request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = parsed;
    logger.error('twilio_request_failed', {
      correlation_id: correlationId,
      twilio_step: context.step || 'request',
      method,
      path,
      account_sid_suffix: twilioAccountSuffix(accountSid),
      status: response.status,
      duration_ms: Date.now() - requestStart,
      error: {
        message: error.message,
        status: error.status,
      },
      request_payload_size: json
        ? Buffer.byteLength(JSON.stringify(json), 'utf8')
        : form
          ? Buffer.byteLength(new URLSearchParams(form).toString(), 'utf8')
          : 0,
      response_size: text ? text.length : 0,
      ...context,
    });
    throw error;
  }

  logger.info('twilio_request_ok', {
    correlation_id: correlationId,
    twilio_step: context.step || 'request',
    method,
    path,
    account_sid_suffix: twilioAccountSuffix(accountSid),
    status: response.status,
    duration_ms: Date.now() - requestStart,
    ...context,
  });

  return parsed;
}

function coerceList(result, keys = []) {
  if (Array.isArray(result)) return result;

  for (const key of keys) {
    if (Array.isArray(result?.[key])) return result[key];
  }

  if (Array.isArray(result?.results)) return result.results;
  if (Array.isArray(result?.items)) return result.items;

  return [];
}

export async function createSubaccount(parentSid, parentToken, friendlyName, context = {}) {
  return twilioRequest({
    baseUrl: API_2010,
    path: '/Accounts.json',
    accountSid: parentSid,
    authToken: parentToken,
    method: 'POST',
    form: { FriendlyName: friendlyName },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function listPolicies({ accountSid, authToken, limit = 200, context = {} }) {
  const result = await twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: '/Policies',
    accountSid,
    authToken,
    query: {
      PageSize: Math.max(1, Math.min(1000, limit)),
    },
    context,
    correlationId: context?.correlation_id || null,
  });

  return coerceList(result, ['policies']);
}

export async function createCustomerProfile({
  accountSid,
  authToken,
  friendlyName,
  email,
  policySid,
  statusCallback,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: '/CustomerProfiles',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      FriendlyName: friendlyName,
      Email: email,
      PolicySid: policySid,
      StatusCallback: statusCallback,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function fetchCustomerProfile({ accountSid, authToken, customerProfileSid, context = {} }) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/CustomerProfiles/${encodeURIComponent(customerProfileSid)}`,
    accountSid,
    authToken,
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createCustomerProfileEntityAssignment({
  accountSid,
  authToken,
  customerProfileSid,
  objectSid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/CustomerProfiles/${encodeURIComponent(customerProfileSid)}/EntityAssignments`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      ObjectSid: objectSid,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createCustomerProfileEvaluation({
  accountSid,
  authToken,
  customerProfileSid,
  policySid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/CustomerProfiles/${encodeURIComponent(customerProfileSid)}/Evaluations`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      PolicySid: policySid,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createEndUser({
  accountSid,
  authToken,
  friendlyName,
  type,
  attributes,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: '/EndUsers',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      FriendlyName: friendlyName,
      Type: type,
      Attributes: attributes,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function listEndUserTypes({ accountSid, authToken, limit = 200, context = {} }) {
  const result = await twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: '/EndUserTypes',
    accountSid,
    authToken,
    query: {
      PageSize: Math.max(1, Math.min(1000, limit)),
    },
    context,
    correlationId: context?.correlation_id || null,
  });

  return coerceList(result, ['end_user_types']);
}

export async function createTrustProduct({
  accountSid,
  authToken,
  friendlyName,
  email,
  policySid,
  statusCallback,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: '/TrustProducts',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      FriendlyName: friendlyName,
      Email: email,
      PolicySid: policySid,
      StatusCallback: statusCallback,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function fetchTrustProduct({
  accountSid,
  authToken,
  trustProductSid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/TrustProducts/${encodeURIComponent(trustProductSid)}`,
    accountSid,
    authToken,
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createTrustProductEntityAssignment({
  accountSid,
  authToken,
  trustProductSid,
  objectSid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/TrustProducts/${encodeURIComponent(trustProductSid)}/EntityAssignments`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      ObjectSid: objectSid,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createTrustProductEvaluation({
  accountSid,
  authToken,
  trustProductSid,
  policySid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: TRUSTHUB_API,
    path: `/TrustProducts/${encodeURIComponent(trustProductSid)}/Evaluations`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      PolicySid: policySid,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function listAvailableLocalNumbers({
  accountSid,
  authToken,
  countryCode = 'US',
  areaCode,
  inRegion,
  nearNumber,
  distance,
  contains,
  limit = 30,
  context = {},
}) {
  const result = await twilioRequest({
    baseUrl: API_2010,
    path: `/Accounts/${encodeURIComponent(accountSid)}/AvailablePhoneNumbers/${encodeURIComponent(countryCode)}/Local.json`,
    accountSid,
    authToken,
    query: {
      AreaCode: areaCode,
      InRegion: inRegion,
      NearNumber: nearNumber,
      Distance: distance,
      Contains: contains,
      SmsEnabled: true,
      VoiceEnabled: true,
      PageSize: Math.max(1, Math.min(100, limit)),
    },
    context,
    correlationId: context?.correlation_id || null,
  });

  return Array.isArray(result?.available_phone_numbers) ? result.available_phone_numbers : [];
}

export async function purchaseIncomingPhoneNumber({
  accountSid,
  authToken,
  phoneNumber,
  voiceUrl,
  smsUrl,
  context = {},
}) {
  return twilioRequest({
    baseUrl: API_2010,
    path: `/Accounts/${encodeURIComponent(accountSid)}/IncomingPhoneNumbers.json`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      PhoneNumber: phoneNumber,
      VoiceUrl: voiceUrl,
      VoiceMethod: 'POST',
      SmsUrl: smsUrl,
      SmsMethod: 'POST',
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createMessagingService({ accountSid, authToken, friendlyName, context = {} }) {
  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: '/Services',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      FriendlyName: friendlyName,
      UseInboundWebhookOnNumber: true,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function addPhoneNumberToMessagingService({
  accountSid,
  authToken,
  messagingServiceSid,
  phoneNumberSid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: `/Services/${encodeURIComponent(messagingServiceSid)}/PhoneNumbers`,
    accountSid,
    authToken,
    method: 'POST',
    form: {
      PhoneNumberSid: phoneNumberSid,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createBrandRegistration({
  accountSid,
  authToken,
  customerProfileBundleSid,
  a2pProfileBundleSid,
  brandType = 'STANDARD',
  skipAutomaticSecVet = false,
  context = {},
}) {
  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: '/a2p/BrandRegistrations',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      CustomerProfileBundleSid: customerProfileBundleSid,
      A2PProfileBundleSid: a2pProfileBundleSid,
      BrandType: brandType,
      SkipAutomaticSecVet: skipAutomaticSecVet,
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function fetchBrandRegistration({ accountSid, authToken, brandSid, context = {} }) {
  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: `/a2p/BrandRegistrations/${encodeURIComponent(brandSid)}`,
    accountSid,
    authToken,
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createUsa2pCampaign({
  accountSid,
  authToken,
  messagingServiceSid,
  brandRegistrationSid,
  payload,
  context = {},
}) {
  const form = {
    BrandRegistrationSid: brandRegistrationSid,
    Description: payload.description,
    MessageFlow: payload.message_flow,
    MessageSamples: payload.message_samples,
    UsAppToPersonUsecase: payload.us_app_to_person_usecase,
    HasEmbeddedLinks: payload.has_embedded_links,
    HasEmbeddedPhone: payload.has_embedded_phone,
    OptInMessage: payload.opt_in_message,
    OptOutMessage: payload.opt_out_message,
    HelpMessage: payload.help_message,
    OptInKeywords: payload.opt_in_keywords,
    OptOutKeywords: payload.opt_out_keywords,
    HelpKeywords: payload.help_keywords,
  };

  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: `/Services/${encodeURIComponent(messagingServiceSid)}/Compliance/Usa2p`,
    accountSid,
    authToken,
    method: 'POST',
    form,
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function fetchUsa2pCampaign({
  accountSid,
  authToken,
  messagingServiceSid,
  usa2pSid,
  context = {},
}) {
  return twilioRequest({
    baseUrl: MESSAGING_API,
    path: `/Services/${encodeURIComponent(messagingServiceSid)}/Compliance/Usa2p/${encodeURIComponent(usa2pSid)}`,
    accountSid,
    authToken,
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createEventStreamSink({
  accountSid,
  authToken,
  description,
  destination,
  method = 'POST',
  context = {},
}) {
  return twilioRequest({
    baseUrl: EVENTS_API,
    path: '/Sinks',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      Description: description,
      SinkType: 'webhook',
      SinkConfiguration: {
        destination,
        method,
        batch_events: false,
      },
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

export async function createEventStreamSubscription({
  accountSid,
  authToken,
  description,
  sinkSid,
  types,
  context = {},
}) {
  return twilioRequest({
    baseUrl: EVENTS_API,
    path: '/Subscriptions',
    accountSid,
    authToken,
    method: 'POST',
    form: {
      Description: description,
      SinkSid: sinkSid,
      Types: types.map((type) => ({ type })),
    },
    context,
    correlationId: context?.correlation_id || null,
  });
}

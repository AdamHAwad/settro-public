function createFacebookApiError(message, code, status = 500) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

export const FACEBOOK_REQUIRED_PAGE_PERMISSIONS = [
  "pages_show_list",
  "business_management",
  "pages_manage_metadata",
  "pages_messaging",
  "pages_read_engagement",
  "pages_manage_posts",
  "publish_video",
];

function getFacebookApiVersion(apiVersion) {
  return String(apiVersion || process.env.META_GRAPH_API_VERSION || "v24.0")
    .trim()
    .toLowerCase();
}

function parseResponsePayload(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

async function fetchGraphJson(url, options, fallbackCode) {
  const response = await fetch(url, options);
  const bodyText = await response.text();
  const payload = parseResponsePayload(bodyText);

  if (!response.ok || payload?.error) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      payload?.text ||
      `Facebook API request failed (${response.status})`;

    throw createFacebookApiError(
      message,
      fallbackCode || `facebook_${response.status}`,
      response.status
    );
  }

  return payload;
}

function normalizeManagedPage(page) {
  const id = String(page?.id || "").trim();
  const name = String(page?.name || "").trim() || id;
  const accessToken = String(page?.access_token || "").trim();
  const tasks = Array.from(
    new Set(
      (Array.isArray(page?.tasks) ? page.tasks : [])
        .map((task) => String(task || "").trim().toUpperCase())
        .filter(Boolean)
    )
  );

  if (!id) {
    return null;
  }

  return {
    id,
    name,
    accessToken: accessToken || null,
    hasAccessToken: accessToken.length > 0,
    tasks,
  };
}

export function classifyFacebookManagedPages(pages) {
  const count = Array.isArray(pages) ? pages.length : 0;
  if (count === 0) return "none";
  if (count === 1) return "single";
  return "multiple";
}

export function findFacebookManagedPage(pages, pageId) {
  const targetId = String(pageId || "").trim();
  if (!targetId || !Array.isArray(pages)) return null;

  return (
    pages.find((page) => String(page?.id || "").trim() === targetId) || null
  );
}

/**
 * @param {{ accessToken: string, apiVersion?: string }} params
 */
export async function fetchFacebookManagedPageInventory({
  accessToken,
  apiVersion,
} = {}) {
  const trimmedToken = String(accessToken || "").trim();
  if (!trimmedToken) {
    throw createFacebookApiError(
      "Facebook access token is missing.",
      "facebook_access_token_missing",
      400
    );
  }

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/me/accounts`
  );
  url.searchParams.set("access_token", trimmedToken);
  url.searchParams.set("fields", "id,name,access_token,tasks");

  const payload = await fetchGraphJson(
    url.toString(),
    { method: "GET" },
    "facebook_pages_fetch_failed"
  );

  return Array.from(
    new Map(
      (Array.isArray(payload?.data) ? payload.data : [])
        .map(normalizeManagedPage)
        .filter(Boolean)
        .map((page) => [page.id, page])
    ).values()
  );
}

/**
 * @param {{ accessToken: string, apiVersion?: string }} params
 */
export async function fetchFacebookManagedPages(params = {}) {
  const inventory = await fetchFacebookManagedPageInventory(params);
  return inventory
    .filter((page) => page.hasAccessToken)
    .map(({ id, name, accessToken, tasks }) => ({
      id,
      name,
      accessToken,
      tasks,
    }));
}

/**
 * @param {{ accessToken: string, apiVersion?: string }} params
 */
export async function fetchFacebookGrantedPermissions({
  accessToken,
  apiVersion,
} = {}) {
  const trimmedToken = String(accessToken || "").trim();
  if (!trimmedToken) {
    throw createFacebookApiError(
      "Facebook access token is missing.",
      "facebook_access_token_missing",
      400
    );
  }

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/me/permissions`
  );
  url.searchParams.set("access_token", trimmedToken);

  const payload = await fetchGraphJson(
    url.toString(),
    { method: "GET" },
    "facebook_permissions_fetch_failed"
  );

  const granted = [];
  const declined = [];
  const expired = [];
  const pending = [];

  for (const item of Array.isArray(payload?.data) ? payload.data : []) {
    const permission = String(item?.permission || "").trim();
    const status = String(item?.status || "").trim().toLowerCase();

    if (!permission) continue;
    if (status === "granted") granted.push(permission);
    else if (status === "declined") declined.push(permission);
    else if (status === "expired") expired.push(permission);
    else pending.push(permission);
  }

  return { granted, declined, expired, pending };
}

/**
 * @param {{ userAccessToken: string, appId: string, appSecret: string, apiVersion?: string }} params
 */
export async function inspectFacebookUserAccessToken({
  userAccessToken,
  appId,
  appSecret,
  apiVersion,
} = {}) {
  const trimmedToken = String(userAccessToken || "").trim();
  const trimmedAppId = String(appId || "").trim();
  const trimmedAppSecret = String(appSecret || "").trim();

  if (!trimmedToken) {
    throw createFacebookApiError(
      "Facebook access token is missing.",
      "facebook_access_token_missing",
      400
    );
  }

  if (!trimmedAppId || !trimmedAppSecret) {
    throw createFacebookApiError(
      "Facebook app credentials are missing.",
      "facebook_app_credentials_missing",
      500
    );
  }

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/debug_token`
  );
  url.searchParams.set("input_token", trimmedToken);
  url.searchParams.set("access_token", `${trimmedAppId}|${trimmedAppSecret}`);

  const payload = await fetchGraphJson(
    url.toString(),
    { method: "GET" },
    "facebook_token_inspection_failed"
  );

  return {
    appId: String(payload?.data?.app_id || "").trim(),
    type: String(payload?.data?.type || "").trim().toUpperCase(),
    userId: String(payload?.data?.user_id || "").trim(),
    isValid: Boolean(payload?.data?.is_valid),
    expiresAt: Number(payload?.data?.expires_at || 0),
  };
}

/**
 * @param {{ userAccessToken: string, appId: string, appSecret: string, apiVersion?: string }} params
 */
export async function exchangeFacebookUserToken({
  userAccessToken,
  appId,
  appSecret,
  apiVersion,
} = {}) {
  const trimmedToken = String(userAccessToken || "").trim();
  const trimmedAppId = String(appId || "").trim();
  const trimmedAppSecret = String(appSecret || "").trim();

  if (!trimmedToken) {
    throw createFacebookApiError(
      "Facebook access token is missing.",
      "facebook_access_token_missing",
      400
    );
  }

  if (!trimmedAppId || !trimmedAppSecret) {
    throw createFacebookApiError(
      "Facebook app credentials are missing.",
      "facebook_app_credentials_missing",
      500
    );
  }

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/oauth/access_token`
  );
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", trimmedAppId);
  url.searchParams.set("client_secret", trimmedAppSecret);
  url.searchParams.set("fb_exchange_token", trimmedToken);

  const payload = await fetchGraphJson(
    url.toString(),
    { method: "GET" },
    "facebook_long_lived_token_failed"
  );

  const accessToken = String(payload?.access_token || "").trim();
  if (!accessToken) {
    throw createFacebookApiError(
      "Facebook did not return a long-lived access token.",
      "facebook_long_lived_token_missing",
      500
    );
  }

  return accessToken;
}

/**
 * @param {{ accessToken: string, apiVersion?: string }} params
 */
export async function fetchFacebookUserId({
  accessToken,
  apiVersion,
} = {}) {
  const trimmedToken = String(accessToken || "").trim();
  if (!trimmedToken) {
    throw createFacebookApiError(
      "Facebook access token is missing.",
      "facebook_access_token_missing",
      400
    );
  }

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/me`
  );
  url.searchParams.set("fields", "id");
  url.searchParams.set("access_token", trimmedToken);

  const payload = await fetchGraphJson(
    url.toString(),
    { method: "GET" },
    "facebook_user_fetch_failed"
  );

  return String(payload?.id || "").trim() || null;
}

/**
 * @param {{ pageId: string, pageAccessToken: string, apiVersion?: string }} params
 */
export async function subscribeFacebookPageToWebhooks({
  pageId,
  pageAccessToken,
  apiVersion,
} = {}) {
  const subscribedFields = [
    "messages",
    "messaging_postbacks",
    "message_deliveries",
    "message_reads",
  ].join(",");

  const url = new URL(
    `https://graph.facebook.com/${getFacebookApiVersion(apiVersion)}/${pageId}/subscribed_apps`
  );
  url.searchParams.set("subscribed_fields", subscribedFields);
  url.searchParams.set("access_token", String(pageAccessToken || "").trim());

  await fetchGraphJson(
    url.toString(),
    { method: "POST" },
    "facebook_webhook_subscription_failed"
  );
}

/**
 * @param {{ pageId: string, pageAccessToken: string, apiVersion?: string, limit?: number }} params
 */
export async function fetchFacebookPageReadback({
  pageId,
  pageAccessToken,
  apiVersion,
  limit = 5,
} = {}) {
  const trimmedPageId = String(pageId || "").trim();
  const trimmedToken = String(pageAccessToken || "").trim();

  if (!trimmedPageId || !trimmedToken) {
    throw createFacebookApiError(
      "Facebook page connection is missing.",
      "facebook_not_connected",
      400
    );
  }

  const normalizedLimit = Math.max(1, Math.min(10, Number(limit) || 5));
  const version = getFacebookApiVersion(apiVersion);

  const pageUrl = new URL(
    `https://graph.facebook.com/${version}/${trimmedPageId}`
  );
  pageUrl.searchParams.set("fields", "id,name");
  pageUrl.searchParams.set("access_token", trimmedToken);

  const videosUrl = new URL(
    `https://graph.facebook.com/${version}/${trimmedPageId}/videos`
  );
  videosUrl.searchParams.set("fields", "id,description,updated_time");
  videosUrl.searchParams.set("limit", String(normalizedLimit));
  videosUrl.searchParams.set("access_token", trimmedToken);

  const [pagePayload, videosPayload] = await Promise.all([
    fetchGraphJson(
      pageUrl.toString(),
      { method: "GET" },
      "facebook_page_readback_failed"
    ),
    fetchGraphJson(
      videosUrl.toString(),
      { method: "GET" },
      "facebook_page_videos_failed"
    ),
  ]);

  const videos = Array.isArray(videosPayload?.data)
    ? videosPayload.data.slice(0, normalizedLimit).map((video) => ({
        id: String(video?.id || "").trim(),
        description: String(video?.description || "").trim() || null,
        updatedTime: String(video?.updated_time || "").trim(),
      }))
    : [];

  return {
    page: {
      id: String(pagePayload?.id || trimmedPageId).trim(),
      name: String(pagePayload?.name || "").trim() || trimmedPageId,
    },
    videos: videos.filter((video) => video.id.length > 0),
  };
}

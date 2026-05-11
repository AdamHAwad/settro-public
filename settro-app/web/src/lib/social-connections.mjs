function normalizeString(value) {
  const normalized = String(value ?? "").trim();
  return normalized.length > 0 ? normalized : null;
}

export function buildRestaurantSocialConnections(input) {
  const instagramAccountId = normalizeString(input?.instagram_account_id);
  const instagramAccessToken = normalizeString(input?.instagram_access_token);
  const instagramBusinessAccountId = normalizeString(
    input?.instagram_business_account_id
  );
  const facebookPageId = normalizeString(input?.facebook_page_id);
  const facebookPageName = normalizeString(input?.facebook_page_name);
  const facebookAccessToken = normalizeString(input?.facebook_page_access_token);

  const instagramConnected = Boolean(
    instagramAccountId && instagramAccessToken
  );
  const facebookConnected = Boolean(facebookPageId && facebookAccessToken);

  return {
    instagram: {
      connected: instagramConnected,
      displayName: instagramAccountId,
      accountId: instagramAccountId,
      businessAccountId: instagramBusinessAccountId,
      needsReconnect: Boolean(instagramAccountId) && !instagramConnected,
    },
    facebook: {
      connected: facebookConnected,
      displayName: facebookPageName,
      pageId: facebookPageId,
      needsReconnect: Boolean(facebookPageId) && !facebookConnected,
    },
  };
}

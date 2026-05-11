function normalize(value: string | undefined | null): string {
  return String(value || "").trim();
}

export function getInstagramClientId(): string {
  const explicitInstagramClientId = normalize(process.env.INSTAGRAM_CLIENT_ID);
  if (explicitInstagramClientId) return explicitInstagramClientId;

  const explicitInstagramAppId = normalize(process.env.INSTAGRAM_APP_ID);
  if (explicitInstagramAppId) return explicitInstagramAppId;

  return "";
}

export function getInstagramAppSecretForClient(clientId: string): string | null {
  const normalizedClientId = normalize(clientId);
  const instagramSecret =
    normalize(process.env.INSTAGRAM_APP_SECRET) ||
    normalize(process.env.META_APP_SECRET);
  const instagramClientIds = new Set(
    [process.env.INSTAGRAM_CLIENT_ID, process.env.INSTAGRAM_APP_ID]
      .map((value) => normalize(value))
      .filter(Boolean)
  );

  if (
    normalizedClientId &&
    instagramClientIds.has(normalizedClientId) &&
    instagramSecret
  ) {
    return instagramSecret;
  }

  return instagramSecret || null;
}

/**
 * Returns the Facebook App credentials for use with the `graph.facebook.com/{appId}/subscriptions`
 * endpoint. Prefers FACEBOOK_APP_ID + FACEBOOK_APP_SECRET, falls back to Instagram credentials.
 */
export function getFacebookAppCredentials(): { appId: string; appSecret: string } | null {
  const fbAppId = normalize(process.env.FACEBOOK_APP_ID);
  const fbAppSecret =
    normalize(process.env.FACEBOOK_APP_SECRET) || normalize(process.env.META_APP_SECRET);

  if (fbAppId && fbAppSecret) {
    return { appId: fbAppId, appSecret: fbAppSecret };
  }

  // Fall back to Instagram credentials (they may work if both apps share the same Meta App)
  const igClientId = getInstagramClientId();
  const igAppSecret =
    normalize(process.env.INSTAGRAM_APP_SECRET) || normalize(process.env.META_APP_SECRET);

  if (igClientId && igAppSecret) {
    return { appId: igClientId, appSecret: igAppSecret };
  }

  return null;
}

export function getInstagramWebhookSecrets(): string[] {
  return Array.from(
    new Set(
      [
        process.env.INSTAGRAM_APP_SECRET,
        process.env.FACEBOOK_APP_SECRET,
        process.env.META_APP_SECRET,
      ]
        .map((value) => normalize(value))
        .filter(Boolean)
    )
  );
}

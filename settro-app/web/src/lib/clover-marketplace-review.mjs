export function buildPlaceholderRestaurantName(merchantId) {
  const suffix = String(merchantId || "").slice(-6).toUpperCase();
  return suffix ? `Clover Merchant ${suffix}` : "Clover Merchant";
}

function normalizeString(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function toObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function buildMarketplaceTrialEndsAtIso(now = new Date()) {
  const nextYear = new Date(now);
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  return nextYear.toISOString();
}

export function buildMarketplaceRestaurantSeed(merchantId, now = new Date()) {
  return {
    name: buildPlaceholderRestaurantName(merchantId),
    ordering_site_type: "clover",
    install_source: "clover_marketplace",
    clover_merchant_id: merchantId,
    onboarding_completed: true,
    onboarding_step: 8,
    subscription_plan: "minimal",
    subscription_status: "trial",
    trial_ends_at: buildMarketplaceTrialEndsAtIso(now),
    ai_ordering_enabled: true,
  };
}

export function isAdoptableMarketplacePlaceholder(restaurant) {
  const config = toObject(restaurant?.ordering_site_config);
  const orderingSiteType = normalizeString(restaurant?.ordering_site_type);
  const installSource = normalizeString(restaurant?.install_source);
  const cloverMerchantId = normalizeString(restaurant?.clover_merchant_id);
  const subscriptionStatus = normalizeString(restaurant?.subscription_status);

  return (
    !installSource &&
    !cloverMerchantId &&
    (orderingSiteType === "" || orderingSiteType === "square") &&
    restaurant?.onboarding_completed !== true &&
    (subscriptionStatus === "" || subscriptionStatus === "pending") &&
    Object.keys(config).length === 0
  );
}

export function buildMarketplaceRestaurantAdoptionPatch(
  restaurant,
  merchantId,
  now = new Date()
) {
  if (!isAdoptableMarketplacePlaceholder(restaurant)) {
    throw new Error("Restaurant is not a safe Clover marketplace adoption candidate");
  }

  const seed = buildMarketplaceRestaurantSeed(merchantId, now);

  return {
    ordering_site_type: seed.ordering_site_type,
    ordering_site_config: {
      clover_merchant_id: seed.clover_merchant_id,
    },
    install_source: seed.install_source,
    clover_merchant_id: seed.clover_merchant_id,
    onboarding_completed: seed.onboarding_completed,
    onboarding_step: seed.onboarding_step,
    subscription_plan: seed.subscription_plan,
    subscription_status: seed.subscription_status,
    trial_ends_at: seed.trial_ends_at,
    ai_ordering_enabled: seed.ai_ordering_enabled,
  };
}

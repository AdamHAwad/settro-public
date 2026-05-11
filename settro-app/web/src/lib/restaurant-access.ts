type NullableString = string | null | undefined;

export interface RestaurantAccessRecord {
  id?: string | null;
  subscription_status?: NullableString;
  subscription_plan?: NullableString;
  onboarding_completed?: boolean | null;
  install_source?: NullableString;
  clover_merchant_id?: NullableString;
  ordering_site_type?: NullableString;
  ordering_site_config?: unknown;
}

export type RestaurantRedirectTarget =
  | "/register"
  | "/subscribe"
  | "/onboarding"
  | "/dashboard";

function normalizeString(value: NullableString): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function toObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function unwrapRelatedRestaurant<T>(
  value: T | T[] | null | undefined
): T | null {
  if (Array.isArray(value)) {
    return value[0] || null;
  }

  return value ?? null;
}

export function getRestaurantCloverMerchantId(
  restaurant: RestaurantAccessRecord | null | undefined
): string | null {
  const topLevel = normalizeString(restaurant?.clover_merchant_id);
  if (topLevel) {
    return topLevel;
  }

  const config = toObject(restaurant?.ordering_site_config);
  const configMerchantId = normalizeString(
    typeof config.clover_merchant_id === "string"
      ? config.clover_merchant_id
      : null
  );

  return configMerchantId || null;
}

export function isCloverMarketplaceInstall(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  return normalizeString(restaurant?.install_source) === "clover_marketplace";
}

export function isCloverMarketplaceEligible(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  const config = toObject(restaurant?.ordering_site_config);
  const accessToken = normalizeString(
    typeof config.clover_access_token === "string"
      ? config.clover_access_token
      : null
  );

  return (
    isCloverMarketplaceInstall(restaurant) &&
    normalizeString(restaurant?.ordering_site_type) === "clover" &&
    Boolean(getRestaurantCloverMerchantId(restaurant)) &&
    Boolean(accessToken)
  );
}

export function hasDashboardSubscriptionAccess(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  const subscriptionStatus = normalizeString(restaurant?.subscription_status);

  if (
    subscriptionStatus === "active" ||
    subscriptionStatus === "grace_period"
  ) {
    return true;
  }

  return (
    isCloverMarketplaceInstall(restaurant) && subscriptionStatus === "trial"
  );
}

export function hasDashboardOnboardingAccess(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  return (
    restaurant?.onboarding_completed === true ||
    isCloverMarketplaceInstall(restaurant)
  );
}

export function getRestaurantRedirectTarget(
  restaurant: RestaurantAccessRecord | null | undefined
): RestaurantRedirectTarget {
  if (!restaurant?.id) {
    return "/register";
  }

  if (!hasDashboardSubscriptionAccess(restaurant)) {
    return "/subscribe";
  }

  if (!hasDashboardOnboardingAccess(restaurant)) {
    return "/onboarding";
  }

  return "/dashboard";
}

export function shouldShowCloverDemo(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  return (
    isCloverMarketplaceEligible(restaurant) &&
    hasDashboardSubscriptionAccess(restaurant)
  );
}

export function shouldShowSocialOnboardingChecklist(
  restaurant: RestaurantAccessRecord | null | undefined
): boolean {
  return !isCloverMarketplaceInstall(restaurant);
}

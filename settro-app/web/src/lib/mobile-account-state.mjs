import {
  ONBOARDING_TOTAL_STEPS,
  getActivationState,
  getConnectedPosProvider,
  hasConnectedPos,
  isCloverMarketplaceRestaurant,
  mergeActivationState,
  isVerificationComplete,
  normalizeUsForwardNumber,
  requiresForwardNumber,
  resolveOnboardingStep,
} from "./onboarding-flow.js";

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function toObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : {};
}

function hasActivationImageCandidates(activation) {
  return (
    activation.food_image_candidates.length > 0 ||
    activation.fallback_image_candidates.length > 0
  );
}

function buildWebsiteCrawlActivationBackfill(latestWebsiteCrawl) {
  const payload = toObject(latestWebsiteCrawl);
  const crawlBrandData = toObject(payload.brandData);
  const crawlActivation = toObject(crawlBrandData.activation);
  const updates = {};

  const assignArray = (key, preferredValue, fallbackValue = undefined) => {
    const nextValue = Array.isArray(preferredValue)
      ? preferredValue
      : Array.isArray(fallbackValue)
        ? fallbackValue
        : null;
    if (nextValue && nextValue.length > 0) {
      updates[key] = nextValue;
    }
  };

  const assignObject = (key, preferredValue, fallbackValue = undefined) => {
    const nextValue = Object.keys(toObject(preferredValue)).length > 0
      ? toObject(preferredValue)
      : toObject(fallbackValue);
    if (Object.keys(nextValue).length > 0) {
      updates[key] = nextValue;
    }
  };

  const assignString = (key, value) => {
    const normalized = normalizeString(value);
    if (normalized) {
      updates[key] = normalized;
    }
  };

  assignArray(
    "food_image_candidates",
    crawlActivation.food_image_candidates,
    payload.food_image_candidates
  );
  assignArray(
    "fallback_image_candidates",
    crawlActivation.fallback_image_candidates,
    payload.fallback_image_candidates
  );
  assignObject(
    "image_scan_summary",
    crawlActivation.image_scan_summary,
    payload.image_scan_summary
  );

  if (!hasActivationImageCandidates(getActivationState({ activation: updates }))) {
    return null;
  }

  return updates;
}

export function backfillRestaurantActivationFromLatestWebsiteCrawl({
  restaurant,
  latestWebsiteCrawl,
}) {
  const normalizedRestaurant = toObject(restaurant);
  if (Object.keys(normalizedRestaurant).length === 0) {
    return restaurant;
  }

  const currentActivation = getActivationState(normalizedRestaurant.scraped_brand_data);
  if (hasActivationImageCandidates(currentActivation)) {
    return normalizedRestaurant;
  }

  const activationUpdates = buildWebsiteCrawlActivationBackfill(latestWebsiteCrawl);
  if (!activationUpdates) {
    return normalizedRestaurant;
  }

  return {
    ...normalizedRestaurant,
    scraped_brand_data: mergeActivationState(
      normalizedRestaurant.scraped_brand_data,
      activationUpdates
    ),
  };
}

function hasDashboardSubscriptionAccess(restaurant) {
  const subscriptionStatus = normalizeString(restaurant?.subscription_status).toLowerCase();
  if (subscriptionStatus === "active" || subscriptionStatus === "grace_period") {
    return true;
  }

  return (
    isCloverMarketplaceRestaurant(restaurant) &&
    subscriptionStatus === "trial"
  );
}

function hasDashboardOnboardingAccess(restaurant) {
  return (
    restaurant?.onboarding_completed === true ||
    isCloverMarketplaceRestaurant(restaurant)
  );
}

export function getMobileRedirectTarget(restaurant) {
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

export function buildMenuStatusSnapshot({ restaurant, menuCache }) {
  const websiteSlug = normalizeString(restaurant?.website_slug) || null;
  const orderingSiteType = normalizeString(restaurant?.ordering_site_type).toLowerCase();
  const posType =
    orderingSiteType === "square" ? "square"
    : orderingSiteType === "clover" ? "clover"
    : null;

  if (!posType) {
    return {
      status: "pending",
      itemCount: 0,
      categoryCount: 0,
      error: null,
      startedAt: null,
      lastSyncedAt: null,
      websiteSlug,
      unsupported: true,
    };
  }

  if (!menuCache) {
    return {
      status: "pending",
      itemCount: 0,
      categoryCount: 0,
      error: null,
      startedAt: null,
      lastSyncedAt: null,
      websiteSlug,
      unsupported: false,
    };
  }

  let status = "pending";
  if (menuCache.scrape_status === "in_progress") {
    status = "in_progress";
  } else if (menuCache.scrape_status === "completed") {
    const totalItemsFromData =
      menuCache.menu_data && typeof menuCache.menu_data === "object"
        ? menuCache.menu_data.total_items ?? 0
        : 0;
    const hasItems =
      (menuCache.item_count && menuCache.item_count > 0) ||
      totalItemsFromData > 0;
    status = hasItems ? "completed" : "failed";
  } else if (menuCache.scrape_status === "failed" || menuCache.scrape_error) {
    status = "failed";
  }

  let itemCount = menuCache.item_count || 0;
  let categoryCount = menuCache.category_count || 0;

  if (
    itemCount === 0 &&
    menuCache.menu_data &&
    typeof menuCache.menu_data === "object" &&
    Array.isArray(menuCache.menu_data.menus)
  ) {
    for (const menu of menuCache.menu_data.menus) {
      if (!Array.isArray(menu?.groups)) continue;
      categoryCount += menu.groups.length;
      for (const group of menu.groups) {
        if (Array.isArray(group?.items)) {
          itemCount += group.items.length;
        }
      }
    }
  }

  return {
    status,
    itemCount,
    categoryCount,
    error: menuCache.scrape_error || null,
    startedAt: menuCache.scrape_started_at || null,
    lastSyncedAt: menuCache.last_synced_at || null,
    websiteSlug,
    unsupported: false,
  };
}

export function buildMobileAccountState({
  user,
  membership,
  restaurant,
  channelConnections,
  menuStatus,
}) {
  const activation = getActivationState(restaurant?.scraped_brand_data);
  const normalizedRestaurant = restaurant || null;

  return {
    user: {
      id: normalizeString(user?.id),
      email: normalizeString(user?.email),
      firstName: normalizeString(user?.first_name) || null,
      lastName: normalizeString(user?.last_name) || null,
      profilePictureUrl: normalizeString(user?.user_metadata?.avatar_url) || null,
    },
    restaurant: {
      id: normalizeString(normalizedRestaurant?.id),
      name: normalizeString(normalizedRestaurant?.name) || null,
      role: normalizeString(membership?.role) || null,
      subscriptionStatus: normalizeString(normalizedRestaurant?.subscription_status) || null,
      subscriptionPlan: normalizeString(normalizedRestaurant?.subscription_plan) || null,
    },
    redirectTarget: getMobileRedirectTarget(normalizedRestaurant),
    channelConnections,
    onboarding: {
      totalSteps: ONBOARDING_TOTAL_STEPS,
      currentStep: resolveOnboardingStep(normalizedRestaurant),
      completed: normalizedRestaurant?.onboarding_completed === true,
      websiteUrl: normalizeString(normalizedRestaurant?.existing_website_url) || null,
      googlePlaceId: normalizeString(normalizedRestaurant?.google_place_id) || null,
      primaryForwardNumber:
        normalizeString(normalizedRestaurant?.primary_forward_number) || null,
      requiresForwardNumber: requiresForwardNumber(normalizedRestaurant?.subscription_plan),
      verificationComplete: isVerificationComplete(normalizedRestaurant),
      activation,
      menu: menuStatus,
      pos: {
        connected: hasConnectedPos(normalizedRestaurant),
        provider: getConnectedPosProvider(normalizedRestaurant),
        orderingSiteType:
          normalizeString(normalizedRestaurant?.ordering_site_type) || null,
        installSource:
          normalizeString(normalizedRestaurant?.install_source) || null,
        isCloverMarketplace: isCloverMarketplaceRestaurant(normalizedRestaurant),
      },
      operations: {
        existingWebsiteUrl:
          normalizeString(normalizedRestaurant?.existing_website_url) || null,
        googlePlaceId: normalizeString(normalizedRestaurant?.google_place_id) || null,
        primaryForwardNumber:
          normalizeString(normalizedRestaurant?.primary_forward_number) || null,
        normalizedForwardNumber:
          normalizeUsForwardNumber(normalizedRestaurant?.primary_forward_number) || null,
        orderingSiteType:
          normalizeString(normalizedRestaurant?.ordering_site_type) || null,
      },
      verification: {
        legalBusinessName:
          normalizeString(normalizedRestaurant?.legal_business_name) || null,
        dbaName: normalizeString(normalizedRestaurant?.dba_name) || null,
        ein: normalizeString(normalizedRestaurant?.ein) || null,
        businessType:
          normalizeString(normalizedRestaurant?.business_type) || null,
        companyType:
          normalizeString(normalizedRestaurant?.company_type) || null,
        stockExchange:
          normalizeString(normalizedRestaurant?.stock_exchange) || null,
        stockTicker:
          normalizeString(normalizedRestaurant?.stock_ticker) || null,
        repFirstName:
          normalizeString(normalizedRestaurant?.rep_first_name) || null,
        repLastName:
          normalizeString(normalizedRestaurant?.rep_last_name) || null,
        repEmail: normalizeString(normalizedRestaurant?.rep_email) || null,
        repPhone: normalizeString(normalizedRestaurant?.rep_phone) || null,
        repJobTitle:
          normalizeString(normalizedRestaurant?.rep_job_title) || null,
        repJobPosition:
          normalizeString(normalizedRestaurant?.rep_job_position) || null,
        streetAddress:
          normalizeString(normalizedRestaurant?.street_address) || null,
        streetAddress2:
          normalizeString(normalizedRestaurant?.street_address_2) || null,
        city: normalizeString(normalizedRestaurant?.city) || null,
        state: normalizeString(normalizedRestaurant?.state) || null,
        zipCode: normalizeString(normalizedRestaurant?.zip_code) || null,
      },
      website: {
        slug: normalizeString(normalizedRestaurant?.website_slug) || null,
        generatedAt:
          normalizeString(normalizedRestaurant?.website_generated_at) || null,
      },
      branding: {
        scrapedBrandData: toObject(normalizedRestaurant?.scraped_brand_data),
        brandLogoPath:
          normalizeString(normalizedRestaurant?.brand_logo_path) || null,
        brandLogoSourceUrl:
          normalizeString(normalizedRestaurant?.brand_logo_source_url) || null,
        brandLogoStatus:
          normalizeString(normalizedRestaurant?.brand_logo_status) || null,
        brandLogoError:
          normalizeString(normalizedRestaurant?.brand_logo_error) || null,
      },
    },
  };
}

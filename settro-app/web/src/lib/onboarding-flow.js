const APP_URL_FALLBACK = "https://settro.local";

export const ONBOARDING_TOTAL_STEPS = 8;
export const ONBOARDING_STEP_PARAM = "step";
export const ONBOARDING_STEP_LABELS = [
  "Website URL",
  "Choose Food Photo",
  "Generate Your Video",
  "Connect to Post Your Video",
  "Restaurant Identity + POS",
  "Hosted Menu Preview",
  "Business Verification",
  "Finish Setup",
];

const SOCIAL_CHANNELS = new Set(["facebook", "instagram"]);
const POS_PROVIDERS = new Set(["square", "clover"]);

function toObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : {};
}

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeChannelList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .map((entry) => normalizeString(entry).toLowerCase())
      .filter((entry) => SOCIAL_CHANNELS.has(entry))
  )];
}

function normalizeBoolean(value) {
  return value === true;
}

export function normalizeOnboardingStepNumber(value, fallback = 1) {
  const numeric = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(ONBOARDING_TOTAL_STEPS, Math.max(1, numeric));
}

export function normalizeRelativeReturnTo(value, fallbackPath = "/") {
  const fallback = normalizeString(fallbackPath).startsWith("/")
    ? normalizeString(fallbackPath)
    : "/";
  const raw = normalizeString(value);

  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }

  try {
    const url = new URL(raw, APP_URL_FALLBACK);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function appendSearchParams(path, params = {}) {
  const normalizedPath = normalizeRelativeReturnTo(path, "/");
  const url = new URL(normalizedPath, APP_URL_FALLBACK);

  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") {
      url.searchParams.delete(key);
      continue;
    }
    url.searchParams.set(key, String(value));
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function createOnboardingReturnTo(step, extraParams = {}) {
  return appendSearchParams("/onboarding", {
    ...extraParams,
    [ONBOARDING_STEP_PARAM]: normalizeOnboardingStepNumber(step, 1),
  });
}

export function normalizeOnboardingReturnTo(value, fallbackStep = 4) {
  const fallback = createOnboardingReturnTo(fallbackStep);
  const normalized = normalizeRelativeReturnTo(value, fallback);

  try {
    const url = new URL(normalized, APP_URL_FALLBACK);
    if (url.pathname !== "/onboarding") {
      return fallback;
    }
    url.searchParams.set(
      ONBOARDING_STEP_PARAM,
      String(
        normalizeOnboardingStepNumber(
          url.searchParams.get(ONBOARDING_STEP_PARAM),
          fallbackStep
        )
      )
    );
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function getActivationState(scrapedBrandData) {
  const brandData = toObject(scrapedBrandData);
  const activation = toObject(brandData.activation);

  return {
    food_image_candidates: Array.isArray(activation.food_image_candidates)
      ? activation.food_image_candidates
      : [],
    fallback_image_candidates: Array.isArray(activation.fallback_image_candidates)
      ? activation.fallback_image_candidates
      : [],
    image_scan_summary: toObject(activation.image_scan_summary),
    selected_image_url: normalizeString(activation.selected_image_url) || null,
    selection_mode: normalizeString(activation.selection_mode) || null,
    activation_studio_project_id:
      normalizeString(activation.activation_studio_project_id) || null,
    video_status: normalizeString(activation.video_status) || null,
    video_skip_reason: normalizeString(activation.video_skip_reason) || null,
    video_preview_acknowledged: normalizeBoolean(
      activation.video_preview_acknowledged
    ),
    publish_status: normalizeString(activation.publish_status) || null,
    publish_targets: normalizeChannelList(activation.publish_targets),
    publish_completed_channels: normalizeChannelList(
      activation.publish_completed_channels
    ),
    publish_failed_channels: normalizeChannelList(
      activation.publish_failed_channels
    ),
    publish_skip_reason: normalizeString(activation.publish_skip_reason) || null,
    menu_preview_acknowledged: normalizeBoolean(
      activation.menu_preview_acknowledged
    ),
    finish_setup_confirmed: normalizeBoolean(activation.finish_setup_confirmed),
  };
}

export function mergeActivationState(scrapedBrandData, updates = {}) {
  const brandData = toObject(scrapedBrandData);
  const currentActivation = toObject(brandData.activation);
  const {
    interior_image_candidates: _legacyInteriorImageCandidates,
    default_interior_image_url: _legacyDefaultInteriorImageUrl,
    selected_interior_image_url: _legacySelectedInteriorImageUrl,
    interior_selection_mode: _legacyInteriorSelectionMode,
    ...currentActivationWithoutInterior
  } = currentActivation;
  const nextActivation = {
    ...currentActivationWithoutInterior,
    ...toObject(updates),
  };

  return {
    ...brandData,
    activation: nextActivation,
  };
}

export function requiresForwardNumber(subscriptionPlan) {
  const normalized = normalizeString(subscriptionPlan).toLowerCase();
  return normalized === "growth" || normalized === "scale";
}

export function isCloverMarketplaceRestaurant(restaurant) {
  return normalizeString(restaurant?.install_source).toLowerCase() === "clover_marketplace";
}

export function normalizeUsForwardNumber(value) {
  const digits = normalizeString(value).replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function hasConnectedPos(restaurant) {
  const provider = normalizeString(restaurant?.ordering_site_type).toLowerCase();
  if (!POS_PROVIDERS.has(provider)) return false;

  const config = toObject(restaurant?.ordering_site_config);
  if (provider === "square") {
    return Boolean(
      normalizeString(config.square_access_token) ||
        normalizeString(config.square_merchant_id)
    );
  }

  return Boolean(
    normalizeString(config.clover_access_token) ||
      normalizeString(config.clover_merchant_id) ||
      normalizeString(config.clover_api_access_key)
  );
}

export function getConnectedPosProvider(restaurant) {
  const provider = normalizeString(restaurant?.ordering_site_type).toLowerCase();
  return hasConnectedPos(restaurant) ? provider : null;
}

export function isVerificationComplete(restaurant) {
  const companyType = normalizeString(restaurant?.company_type) || "private";
  const legalBusinessName = normalizeString(restaurant?.legal_business_name);
  const dbaName = normalizeString(restaurant?.dba_name);
  const einDigits = normalizeString(restaurant?.ein).replace(/\D/g, "");
  const businessType = normalizeString(restaurant?.business_type);
  const stockExchange = normalizeString(restaurant?.stock_exchange);
  const stockTicker = normalizeString(restaurant?.stock_ticker);

  if (legalBusinessName.length < 2) return false;
  if (dbaName.length < 2) return false;
  if (einDigits.length !== 9) return false;
  if (!businessType) return false;
  if (companyType === "public" && (!stockExchange || !stockTicker)) {
    return false;
  }

  const repFirstName = normalizeString(restaurant?.rep_first_name);
  const repLastName = normalizeString(restaurant?.rep_last_name);
  const repEmail = normalizeString(restaurant?.rep_email);
  const repPhoneDigits = normalizeString(restaurant?.rep_phone).replace(/\D/g, "");
  const repJobTitle = normalizeString(restaurant?.rep_job_title);
  const repJobPosition = normalizeString(restaurant?.rep_job_position);
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!repFirstName || !repLastName) return false;
  if (!emailRegex.test(repEmail)) return false;
  if (repPhoneDigits.length !== 10) return false;
  if (!repJobTitle || !repJobPosition) return false;

  const streetAddress = normalizeString(restaurant?.street_address);
  const city = normalizeString(restaurant?.city);
  const state = normalizeString(restaurant?.state);
  const zipDigits = normalizeString(restaurant?.zip_code).replace(/\D/g, "");

  if (!streetAddress || !/\d/.test(streetAddress)) return false;
  if (city.length < 2) return false;
  if (!state) return false;
  if (zipDigits.length !== 5 && zipDigits.length !== 9) return false;

  return true;
}

function hasCompletedWebsiteStep(restaurant, activation) {
  const websiteUrl = normalizeString(restaurant?.existing_website_url);
  if (!websiteUrl) return false;

  const brandData = toObject(restaurant?.scraped_brand_data);
  const hasLegacyImages =
    Array.isArray(brandData.heroImages) && brandData.heroImages.length > 0;
  const hasActivationImages =
    activation.food_image_candidates.length > 0 ||
    activation.fallback_image_candidates.length > 0;
  const hasActivationSummary =
    Object.keys(activation.image_scan_summary).length > 0;

  return hasLegacyImages || hasActivationImages || hasActivationSummary;
}

function hasCompletedImageStep(activation) {
  return Boolean(activation.selected_image_url) || activation.selection_mode === "skip_video";
}

function hasCompletedVideoStep(activation) {
  return (
    activation.video_status === "skipped" ||
    (activation.video_status === "succeeded" &&
      activation.video_preview_acknowledged === true)
  );
}

function hasCompletedPublishStep(activation) {
  return activation.publish_status === "completed" || activation.publish_status === "skipped";
}

export function resolveOnboardingStep(restaurant) {
  if (restaurant?.onboarding_completed === true || isCloverMarketplaceRestaurant(restaurant)) {
    return ONBOARDING_TOTAL_STEPS;
  }

  const activation = getActivationState(restaurant?.scraped_brand_data);

  if (!hasCompletedWebsiteStep(restaurant, activation)) {
    return 1;
  }

  if (!hasCompletedImageStep(activation)) {
    return 2;
  }

  if (!hasCompletedVideoStep(activation)) {
    return 3;
  }

  if (!hasCompletedPublishStep(activation)) {
    return 4;
  }

  const hasPlaceId = Boolean(normalizeString(restaurant?.google_place_id));
  const forwardReady =
    !requiresForwardNumber(restaurant?.subscription_plan) ||
    Boolean(normalizeUsForwardNumber(restaurant?.primary_forward_number));
  if (!hasPlaceId || !hasConnectedPos(restaurant) || !forwardReady) {
    return 5;
  }

  if (!activation.menu_preview_acknowledged) {
    return 6;
  }

  if (!isVerificationComplete(restaurant)) {
    return 7;
  }

  return 8;
}

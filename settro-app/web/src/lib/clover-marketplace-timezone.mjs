export const DEFAULT_RESTAURANT_TIMEZONE = "America/New_York";

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function shouldBackfillMarketplaceTimezone(
  existingRestaurant,
  nextTimeZone,
  isMarketplaceFlow
) {
  const currentTimeZone = normalizeString(existingRestaurant?.timezone);

  if (!nextTimeZone) {
    return null;
  }

  if (!currentTimeZone) {
    return nextTimeZone;
  }

  // Marketplace launches rely on the restaurants table default until Clover returns
  // the merchant profile. Replace that provisional default with the real merchant timezone.
  if (isMarketplaceFlow && currentTimeZone === DEFAULT_RESTAURANT_TIMEZONE) {
    return nextTimeZone;
  }

  return null;
}

const EXISTING_CLOVER_CONNECT_FLOWS = new Set([
  "onboarding",
  "reconnect",
  "switch",
]);

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeFlow(value) {
  const flow = normalizeString(value).toLowerCase();
  if (EXISTING_CLOVER_CONNECT_FLOWS.has(flow)) {
    return flow;
  }

  return "onboarding";
}

function normalizeReturnTo(value, flow) {
  const fallback =
    flow === "onboarding"
      ? "/onboarding?step=5"
      : "/settings?tab=ordering";
  const raw = normalizeString(value);

  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }

  return raw;
}

function isOwnedMembership(entry) {
  return normalizeString(entry?.role).toLowerCase() === "owner";
}

function isNonMarketplaceRestaurant(restaurant) {
  return normalizeString(restaurant?.install_source).toLowerCase() !== "clover_marketplace";
}

function isExistingCloverConnectState(parsedState) {
  if (!parsedState || typeof parsedState !== "object") {
    return false;
  }

  const provider = normalizeString(parsedState.provider).toLowerCase();
  if (provider !== "clover") {
    return false;
  }

  if (!EXISTING_CLOVER_CONNECT_FLOWS.has(normalizeFlow(parsedState.flow))) {
    return false;
  }

  return Boolean(normalizeString(parsedState.restaurantId));
}

function buildFallbackContinuation(restaurant) {
  const onboardingCompleted = restaurant?.onboarding_completed === true;
  const flow = onboardingCompleted ? "reconnect" : "onboarding";
  return {
    flow,
    returnTo:
      flow === "onboarding"
        ? "/onboarding?step=5"
        : "/settings?tab=ordering",
  };
}

function buildConflictResult({
  restaurant,
  linkedRestaurantId,
  source,
  flow,
  returnTo,
}) {
  return {
    mode: "conflict",
    source,
    restaurantId: restaurant.id,
    linkedRestaurantId,
    flow,
    returnTo,
    restaurant,
  };
}

function buildUseExistingResult({
  restaurant,
  source,
  flow,
  returnTo,
}) {
  return {
    mode: "use_existing_restaurant",
    source,
    restaurantId: restaurant.id,
    flow,
    returnTo,
    restaurant,
  };
}

export function resolveExistingCloverLaunchTarget({
  parsedState,
  memberships,
  linkedRestaurantId,
}) {
  const ownedMemberships = Array.isArray(memberships)
    ? memberships.filter(
        (entry) => isOwnedMembership(entry) && normalizeString(entry?.restaurant?.id)
      )
    : [];

  const membershipsByRestaurantId = new Map(
    ownedMemberships.map((entry) => [entry.restaurant.id, entry])
  );

  if (isExistingCloverConnectState(parsedState)) {
    const membership = membershipsByRestaurantId.get(
      normalizeString(parsedState.restaurantId)
    );

    if (membership) {
      const flow = normalizeFlow(parsedState.flow);
      const returnTo = normalizeReturnTo(parsedState.returnTo, flow);

      if (linkedRestaurantId && linkedRestaurantId !== membership.restaurant.id) {
        return buildConflictResult({
          restaurant: membership.restaurant,
          linkedRestaurantId,
          source: "signed_state",
          flow,
          returnTo,
        });
      }

      return buildUseExistingResult({
        restaurant: membership.restaurant,
        source: "signed_state",
        flow,
        returnTo,
      });
    }
  }

  const nonMarketplaceOwnedMemberships = ownedMemberships.filter((entry) =>
    isNonMarketplaceRestaurant(entry.restaurant)
  );

  if (nonMarketplaceOwnedMemberships.length === 1) {
    const membership = nonMarketplaceOwnedMemberships[0];
    const { flow, returnTo } = buildFallbackContinuation(membership.restaurant);

    if (linkedRestaurantId && linkedRestaurantId !== membership.restaurant.id) {
      return buildConflictResult({
        restaurant: membership.restaurant,
        linkedRestaurantId,
        source: "single_existing_restaurant",
        flow,
        returnTo,
      });
    }

    return buildUseExistingResult({
      restaurant: membership.restaurant,
      source: "single_existing_restaurant",
      flow,
      returnTo,
    });
  }

  if (nonMarketplaceOwnedMemberships.length > 1) {
    return {
      mode: "blocked_existing_user",
      reason: "ambiguous_existing_restaurants",
    };
  }

  return {
    mode: "marketplace_review",
  };
}

function unwrapRestaurant(value) {
  if (Array.isArray(value)) {
    return value[0] || null;
  }

  return value ?? null;
}

export function selectAuthorizedDemoRestaurantMembership(
  userRestaurants,
  isDemoEligible
) {
  const memberships = Array.isArray(userRestaurants)
    ? [...userRestaurants].sort((left, right) =>
        String(left?.restaurant_id || "").localeCompare(
          String(right?.restaurant_id || "")
        )
      )
    : [];

  for (const membership of memberships) {
    const restaurant = unwrapRestaurant(membership?.restaurants);
    if (!membership?.restaurant_id || !restaurant) {
      continue;
    }

    if (!isDemoEligible(restaurant)) {
      continue;
    }

    return {
      restaurantId: membership.restaurant_id,
      restaurantName: restaurant.name || "Restaurant",
    };
  }

  return null;
}

function normalizeNonEmptyString(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function slugifyRestaurantWebsiteSegment(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function pickRestaurantWebsiteSlugBaseName(restaurant, restaurantId) {
  return (
    normalizeNonEmptyString(restaurant?.dba_name) ||
    normalizeNonEmptyString(restaurant?.legal_business_name) ||
    normalizeNonEmptyString(restaurant?.name) ||
    `restaurant-${String(restaurantId || "").slice(0, 8)}`
  );
}

function buildRestaurantWebsiteSlugCandidate(baseSlug, attempt, restaurantId) {
  if (attempt <= 0) {
    return baseSlug;
  }

  if (attempt <= 100) {
    return `${baseSlug}-${attempt}`;
  }

  return `${baseSlug}-${String(restaurantId || "").slice(0, 8)}`;
}

function isUniqueViolation(error) {
  const code = normalizeNonEmptyString(error?.code);
  if (code === "23505") {
    return true;
  }

  const message = normalizeNonEmptyString(error?.message)?.toLowerCase() || "";
  return message.includes("duplicate key") || message.includes("unique constraint");
}

export async function ensureRestaurantWebsiteSlug(admin, restaurantId) {
  const normalizedRestaurantId = normalizeNonEmptyString(restaurantId);
  if (!normalizedRestaurantId) {
    const error = new Error("restaurantId required");
    error.code = "restaurant_id_required";
    throw error;
  }

  const { data: restaurant, error: fetchError } = await admin
    .from("restaurants")
    .select("id, name, dba_name, legal_business_name, website_slug")
    .eq("id", normalizedRestaurantId)
    .single();

  if (fetchError || !restaurant) {
    const error = new Error("Restaurant not found");
    error.code = "restaurant_not_found";
    error.cause = fetchError || null;
    throw error;
  }

  const existingSlug = normalizeNonEmptyString(restaurant.website_slug);
  if (existingSlug) {
    return {
      slug: existingSlug,
      alreadyExists: true,
    };
  }

  const baseName = pickRestaurantWebsiteSlugBaseName(restaurant, normalizedRestaurantId);
  const baseSlug =
    slugifyRestaurantWebsiteSegment(baseName) ||
    `restaurant-${normalizedRestaurantId.slice(0, 8)}`;

  for (let attempt = 0; attempt <= 101; attempt += 1) {
    const candidate = buildRestaurantWebsiteSlugCandidate(
      baseSlug,
      attempt,
      normalizedRestaurantId
    );

    const { data: conflictingRestaurant, error: conflictError } = await admin
      .from("restaurants")
      .select("id")
      .eq("website_slug", candidate)
      .neq("id", normalizedRestaurantId)
      .maybeSingle();

    if (conflictError) {
      throw conflictError;
    }

    if (conflictingRestaurant) {
      continue;
    }

    const { error: updateError } = await admin
      .from("restaurants")
      .update({ website_slug: candidate })
      .eq("id", normalizedRestaurantId);

    if (!updateError) {
      return {
        slug: candidate,
        alreadyExists: false,
      };
    }

    if (isUniqueViolation(updateError)) {
      continue;
    }

    throw updateError;
  }

  const error = new Error("Failed to generate unique website slug");
  error.code = "website_slug_generation_failed";
  throw error;
}

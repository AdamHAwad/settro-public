import type { AppAuthUser } from "@/lib/auth/workos-user";
import { getCanonicalAppUserId } from "@/lib/auth/workos-app-user";
import { getWorkOSClient } from "@/lib/auth/workos";
import { createAdminClient } from "@/lib/supabase/admin";
import { recoverCloverLaunchPathFromReturnState } from "@/lib/clover-launch-context.mjs";
import {
  buildMarketplaceRestaurantSeed,
  buildMarketplaceRestaurantAdoptionPatch,
  isAdoptableMarketplacePlaceholder,
} from "@/lib/clover-marketplace-review.mjs";
import {
  logCloverReviewEvent,
  summarizeRestaurantAccess,
} from "@/lib/clover-review-logging";

const CLOVER_MARKETPLACE_SUPPORT_EMAIL =
  process.env.SETTRO_SUPPORT_EMAIL || "support@settro.net";
const APP_URL_FALLBACK = "https://settro.local";

export interface CloverLaunchParams {
  merchantId: string | null;
  employeeId: string | null;
  clientId: string | null;
  code: string | null;
  state: string | null;
  error: string | null;
  errorDescription: string | null;
}

export interface CloverMarketplaceRestaurant {
  id: string;
  name: string;
  workos_organization_id: string | null;
  clover_merchant_id: string | null;
  install_source: string | null;
  ordering_site_type: string | null;
  ordering_site_config: Record<string, unknown> | null;
  subscription_status: string | null;
  subscription_plan: string | null;
  onboarding_completed: boolean | null;
}

type UserRestaurantMembership = {
  role: string;
  restaurant: CloverMarketplaceRestaurant;
};

export type CloverRestaurantResolution =
  | {
      status: "ready";
      restaurant: CloverMarketplaceRestaurant;
      membershipRole: string;
      created: boolean;
    }
  | {
      status: "support_block";
      reason: "merchant_linked_elsewhere" | "user_has_other_restaurant";
      restaurantId: string | null;
    };

function normalizeString(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function recoverValueFromLaunchPath(
  launchPath: string | null,
  key: string
): string | null {
  if (!launchPath) {
    return null;
  }

  try {
    const url = new URL(launchPath, APP_URL_FALLBACK);
    return normalizeString(url.searchParams.get(key)) || null;
  } catch {
    return null;
  }
}

function toObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function unwrapRestaurant(
  value: CloverMarketplaceRestaurant | CloverMarketplaceRestaurant[] | null | undefined
): CloverMarketplaceRestaurant | null {
  if (Array.isArray(value)) {
    return value[0] || null;
  }

  return value ?? null;
}

export async function loadUserRestaurantMemberships(
  appUserId: string
): Promise<UserRestaurantMembership[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_restaurants")
    .select(
      "role, restaurants(id, name, workos_organization_id, clover_merchant_id, install_source, ordering_site_type, ordering_site_config, subscription_status, subscription_plan, onboarding_completed)"
    )
    .eq("user_id", appUserId);

  if (error) {
    throw error;
  }

  return (data || [])
    .map((row) => ({
      role: String(row.role || "owner"),
      restaurant: unwrapRestaurant(
        row.restaurants as
          | CloverMarketplaceRestaurant
          | CloverMarketplaceRestaurant[]
          | null
          | undefined
      ),
    }))
    .filter(
      (row): row is UserRestaurantMembership =>
        Boolean(row.restaurant?.id)
    );
}

export async function findRestaurantByCloverMerchantId(
  merchantId: string
): Promise<CloverMarketplaceRestaurant | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("restaurants")
    .select(
      "id, name, workos_organization_id, clover_merchant_id, install_source, ordering_site_type, ordering_site_config, subscription_status, subscription_plan, onboarding_completed"
    )
    .eq("clover_merchant_id", merchantId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ?? null;
}

async function ensureRestaurantOrganization(
  restaurant: CloverMarketplaceRestaurant
) {
  if (restaurant.workos_organization_id) {
    return restaurant.workos_organization_id;
  }

  const workos = getWorkOSClient();
  const organization = await workos.organizations.createOrganization({
    name: restaurant.name,
    externalId: restaurant.id,
    metadata: {
      restaurant_id: restaurant.id,
    },
  });

  const admin = createAdminClient();
  const { error } = await admin
    .from("restaurants")
    .update({
      workos_organization_id: organization.id,
    })
    .eq("id", restaurant.id);

  if (error) {
    throw error;
  }

  return organization.id;
}

async function ensureOrganizationMembership(
  restaurant: CloverMarketplaceRestaurant,
  user: AppAuthUser,
  role: string
) {
  const organizationId = await ensureRestaurantOrganization(restaurant);
  const workos = getWorkOSClient();
  const existingMemberships = await workos.userManagement.listOrganizationMemberships(
    {
      organizationId,
      userId: user.workosUserId,
    }
  );

  if (!existingMemberships.data[0]) {
    await workos.userManagement.createOrganizationMembership({
      organizationId,
      userId: user.workosUserId,
      roleSlug: role === "staff" ? "staff" : "owner",
    });
  }
}

async function createMarketplaceRestaurant(
  user: AppAuthUser,
  appUserId: string,
  merchantId: string
): Promise<CloverMarketplaceRestaurant> {
  const admin = createAdminClient();
  const { data: restaurant, error: restaurantError } = await admin
    .from("restaurants")
    .insert(buildMarketplaceRestaurantSeed(merchantId))
    .select(
      "id, name, workos_organization_id, clover_merchant_id, install_source, ordering_site_type, ordering_site_config, subscription_status, subscription_plan, onboarding_completed"
    )
    .single();

  if (restaurantError || !restaurant) {
    throw restaurantError ?? new Error("Failed to create Clover marketplace restaurant");
  }

  const organizationId = await ensureRestaurantOrganization(restaurant);
  const { error: membershipError } = await admin.from("user_restaurants").insert({
    user_id: appUserId,
    restaurant_id: restaurant.id,
    role: "owner",
  });

  if (membershipError) {
    throw membershipError;
  }

  await ensureOrganizationMembership(
    {
      ...restaurant,
      workos_organization_id: organizationId,
    },
    user,
    "owner"
  );

  return {
    ...restaurant,
    workos_organization_id: organizationId,
  };
}

async function adoptMarketplacePlaceholder(
  user: AppAuthUser,
  membership: UserRestaurantMembership,
  merchantId: string
): Promise<CloverMarketplaceRestaurant> {
  const admin = createAdminClient();
  const patch = buildMarketplaceRestaurantAdoptionPatch(
    membership.restaurant,
    merchantId
  );
  const { data: restaurant, error } = await admin
    .from("restaurants")
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq("id", membership.restaurant.id)
    .select(
      "id, name, workos_organization_id, clover_merchant_id, install_source, ordering_site_type, ordering_site_config, subscription_status, subscription_plan, onboarding_completed"
    )
    .single();

  if (error || !restaurant) {
    throw error ?? new Error("Failed to adopt Clover marketplace restaurant");
  }

  console.info("[clover-marketplace] adopted_placeholder_restaurant", {
    restaurantId: restaurant.id,
    merchantId,
  });

  await ensureOrganizationMembership(restaurant, user, membership.role);
  return restaurant;
}

export function getCloverMarketplaceSupportEmail() {
  return CLOVER_MARKETPLACE_SUPPORT_EMAIL;
}

export function parseCloverLaunchParams(
  searchParams:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
) {
  const getValue = (key: string) => {
    if (searchParams instanceof URLSearchParams) {
      return searchParams.get(key);
    }

    const value = searchParams[key];
    if (Array.isArray(value)) {
      return typeof value[0] === "string" ? value[0] : null;
    }

    return typeof value === "string" ? value : null;
  };

  const recoveredLaunchPath = recoverCloverLaunchPathFromReturnState(searchParams);

  return {
    merchantId:
      normalizeString(getValue("merchant_id")) ||
      normalizeString(getValue("merchantId")) ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "merchant_id") ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "merchantId") ||
      null,
    employeeId:
      normalizeString(getValue("employee_id")) ||
      normalizeString(getValue("employeeId")) ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "employee_id") ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "employeeId") ||
      null,
    clientId:
      normalizeString(getValue("client_id")) ||
      normalizeString(getValue("clientId")) ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "client_id") ||
      recoverValueFromLaunchPath(recoveredLaunchPath, "clientId") ||
      null,
    code: normalizeString(getValue("code")) || null,
    state: normalizeString(getValue("state")) || null,
    error: normalizeString(getValue("error")) || null,
    errorDescription:
      normalizeString(getValue("error_description")) ||
      normalizeString(getValue("errorDescription")) ||
      null,
  } satisfies CloverLaunchParams;
}

export function restaurantNeedsCloverAuthorization(
  restaurant: CloverMarketplaceRestaurant
) {
  if (normalizeString(restaurant.ordering_site_type) !== "clover") {
    return true;
  }

  const config = toObject(restaurant.ordering_site_config);
  const configMerchantId = normalizeString(
    typeof config.clover_merchant_id === "string"
      ? config.clover_merchant_id
      : null
  );
  const accessToken = normalizeString(
    typeof config.clover_access_token === "string"
      ? config.clover_access_token
      : null
  );

  return !configMerchantId || !accessToken;
}

export async function resolveMarketplaceRestaurantForUser(
  user: AppAuthUser,
  merchantId: string,
  options?: {
    traceId?: string | null;
  }
): Promise<CloverRestaurantResolution> {
  const appUserId = await getCanonicalAppUserId(user);
  const traceId = options?.traceId || null;
  const memberships = await loadUserRestaurantMemberships(appUserId);
  const linkedRestaurant = await findRestaurantByCloverMerchantId(merchantId);

  logCloverReviewEvent("marketplace_resolution_loaded", {
    traceId,
    appUserId,
    workosUserId: user.workosUserId,
    merchantId,
    membershipCount: memberships.length,
    memberships: memberships.map((entry) => ({
      role: entry.role,
      restaurant: summarizeRestaurantAccess(entry.restaurant),
    })),
    linkedRestaurant: summarizeRestaurantAccess(linkedRestaurant),
  });

  if (linkedRestaurant) {
    const membership = memberships.find(
      (entry) => entry.restaurant.id === linkedRestaurant.id
    );

    if (!membership) {
      logCloverReviewEvent(
        "marketplace_resolution_support_block",
        {
          traceId,
          appUserId,
          merchantId,
          reason: "merchant_linked_elsewhere",
          linkedRestaurant: summarizeRestaurantAccess(linkedRestaurant),
        },
        "warn"
      );
      return {
        status: "support_block",
        reason: "merchant_linked_elsewhere",
        restaurantId: linkedRestaurant.id,
      };
    }

    await ensureOrganizationMembership(linkedRestaurant, user, membership.role);
    logCloverReviewEvent("marketplace_resolution_ready", {
      traceId,
      appUserId,
      merchantId,
      created: false,
      membershipRole: membership.role,
      restaurant: summarizeRestaurantAccess(linkedRestaurant),
    });

    return {
      status: "ready",
      restaurant: linkedRestaurant,
      membershipRole: membership.role,
      created: false,
    };
  }

  const adoptableMembership = memberships.length === 1 ? memberships[0] : null;
  if (
    adoptableMembership &&
    isAdoptableMarketplacePlaceholder(adoptableMembership.restaurant)
  ) {
    const restaurant = await adoptMarketplacePlaceholder(
      user,
      adoptableMembership,
      merchantId
    );
    logCloverReviewEvent("marketplace_resolution_adopted_placeholder", {
      traceId,
      appUserId,
      merchantId,
      membershipRole: adoptableMembership.role,
      restaurant: summarizeRestaurantAccess(restaurant),
    });

    return {
      status: "ready",
      restaurant,
      membershipRole: adoptableMembership.role,
      created: false,
    };
  }

  if (memberships.length > 0) {
    logCloverReviewEvent(
      "marketplace_resolution_support_block",
      {
        traceId,
        appUserId,
        merchantId,
        reason: "user_has_other_restaurant",
        restaurantId: memberships[0]?.restaurant.id ?? null,
        membershipCount: memberships.length,
      },
      "warn"
    );
    return {
      status: "support_block",
      reason: "user_has_other_restaurant",
      restaurantId: memberships[0]?.restaurant.id ?? null,
    };
  }

  const restaurant = await createMarketplaceRestaurant(user, appUserId, merchantId);
  logCloverReviewEvent("marketplace_resolution_created_restaurant", {
    traceId,
    appUserId,
    merchantId,
    restaurant: summarizeRestaurantAccess(restaurant),
  });
  return {
    status: "ready",
    restaurant,
    membershipRole: "owner",
    created: true,
  };
}

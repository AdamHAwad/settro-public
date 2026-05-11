import { refreshSession } from "@workos-inc/authkit-nextjs";
import type { User } from "@workos-inc/node";
import {
  clearProspectLeadCookie,
  peekProspectLeadCookie,
  persistMcpSignupStartCookie,
} from "@/lib/acquisition/cookies";
import { sendGa4Event } from "@/lib/acquisition/ga4";
import { buildAcquisitionSnapshot } from "@/lib/acquisition/server.js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkOSClient } from "@/lib/auth/workos";
import { ensureCanonicalAppUserIdentity } from "@/lib/auth/workos-app-user";
import type { WorkOSAuthState } from "@/lib/auth/workos-state-cookie";
import {
  logCloverReviewEvent,
  summarizeRestaurantAccess,
  summarizeWorkOSState,
} from "@/lib/clover-review-logging";
import {
  getRestaurantRedirectTarget,
  getRestaurantCloverMerchantId,
} from "@/lib/restaurant-access";

type RestaurantRoutingState = {
  restaurantId: string;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  onboardingCompleted: boolean | null;
  installSource: string | null;
  cloverMerchantId: string | null;
  orderingSiteType: string | null;
  orderingSiteConfig: Record<string, unknown> | null;
};

type BootstrapWorkOSUserOptions = {
  refreshWorkOSSession?: boolean;
  flowSource?: string;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeProspectLeadId(value: string | null) {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  return UUID_RE.test(normalized) ? normalized : null;
}

async function ensureRestaurantForSignup(appUserId: string, user: User, state: WorkOSAuthState) {
  const restaurantName = state.restaurantName?.trim();
  const traceId = state.traceId || state.cloverTraceId || null;
  const acquisition = buildAcquisitionSnapshot(
    state.acquisitionAttribution || {},
    process.env.MCP_ATTRIBUTION_SECRET?.trim() || ""
  );
  const acquisitionAttribution = acquisition?.attribution as
    | Record<string, unknown>
    | undefined;
  const mcpRunId =
    typeof acquisitionAttribution?.mcp_run_id === "string"
      ? acquisitionAttribution.mcp_run_id
      : "";
  const mcpTool =
    typeof acquisitionAttribution?.mcp_tool === "string"
      ? acquisitionAttribution.mcp_tool
      : undefined;
  const mcpCta =
    typeof acquisitionAttribution?.mcp_cta === "string"
      ? acquisitionAttribution.mcp_cta
      : undefined;
  const prospectLeadId = normalizeProspectLeadId(await peekProspectLeadCookie());

  if (!restaurantName) {
    logCloverReviewEvent("workos_bootstrap_signup_missing_restaurant_name", {
      traceId,
      appUserId,
      state: summarizeWorkOSState(state),
    });
    return null;
  }

  const supabase = createAdminClient();
  const { data: existingMembership } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, role, restaurants(id, workos_organization_id, subscription_status, onboarding_completed)")
    .eq("user_id", appUserId)
    .maybeSingle();

  if (existingMembership) {
    const existingRestaurant = Array.isArray(existingMembership.restaurants)
      ? existingMembership.restaurants[0]
      : existingMembership.restaurants;

    logCloverReviewEvent("workos_bootstrap_existing_membership", {
      traceId,
      appUserId,
      restaurantId: existingMembership.restaurant_id,
      subscriptionStatus: existingRestaurant?.subscription_status ?? null,
      onboardingCompleted: existingRestaurant?.onboarding_completed ?? null,
    });

    return {
      restaurantId: existingMembership.restaurant_id,
      workosOrganizationId: existingRestaurant?.workos_organization_id ?? null,
      subscriptionStatus: existingRestaurant?.subscription_status ?? null,
      onboardingCompleted: existingRestaurant?.onboarding_completed ?? null,
    };
  }

  const workos = getWorkOSClient();
  const restaurantSeed: Record<string, unknown> = {
    name: restaurantName,
    timezone: "America/New_York",
    ordering_site_type: "square",
  };

  if (acquisition?.verifiedMcpSignature) {
    restaurantSeed.install_source = "mcp";
    restaurantSeed.acquisition_attribution = acquisition.attribution;
  }

  if (prospectLeadId) {
    restaurantSeed.originating_prospect_lead_id = prospectLeadId;
  }

  const { data: restaurant, error: restaurantError } = await supabase
    .from("restaurants")
    .insert(restaurantSeed)
    .select("id, workos_organization_id, subscription_status, onboarding_completed")
    .single();

  if (restaurantError || !restaurant) {
    throw restaurantError ?? new Error("Failed to create restaurant");
  }

  logCloverReviewEvent("workos_bootstrap_created_restaurant", {
    traceId,
    appUserId,
    restaurantId: restaurant.id,
    restaurantName,
  });

  const organization = restaurant.workos_organization_id
    ? await workos.organizations.getOrganization(restaurant.workos_organization_id)
    : await workos.organizations.createOrganization({
        name: restaurantName,
        externalId: restaurant.id,
        metadata: {
          restaurant_id: restaurant.id,
        },
      });

  if (!restaurant.workos_organization_id) {
    const { error: organizationUpdateError } = await supabase
      .from("restaurants")
      .update({
        workos_organization_id: organization.id,
      })
      .eq("id", restaurant.id);

    if (organizationUpdateError) {
      throw organizationUpdateError;
    }
  }

  const existingMemberships = await workos.userManagement.listOrganizationMemberships({
    organizationId: organization.id,
    userId: user.id,
  });

  const membership = existingMemberships.data[0];

  if (!membership) {
    await workos.userManagement.createOrganizationMembership({
      organizationId: organization.id,
      userId: user.id,
      roleSlug: "owner",
    });
  }

  const { error: userRestaurantError } = await supabase.from("user_restaurants").insert({
    user_id: appUserId,
    restaurant_id: restaurant.id,
    role: "owner",
  });

  if (userRestaurantError) {
    throw userRestaurantError;
  }

  if (state.referralCode?.trim()) {
    const normalizedCode = state.referralCode.trim().toUpperCase();
    const { data: referrer } = await supabase
      .from("restaurants")
      .select("id")
      .eq("referral_code", normalizedCode)
      .maybeSingle();

    if (referrer && referrer.id !== restaurant.id) {
      await supabase.from("restaurants").update({
        referred_by_restaurant_id: referrer.id,
        referral_signup_at: new Date().toISOString(),
      }).eq("id", restaurant.id);

      await supabase.from("referrals").upsert(
        {
          referring_restaurant_id: referrer.id,
          referred_restaurant_id: restaurant.id,
          referral_code: normalizedCode,
          status: "pending",
        },
        {
          onConflict: "referred_restaurant_id",
        }
      );
    }
  }

  if (acquisition?.verifiedMcpSignature && mcpRunId) {
    await sendGa4Event(
      "mcp_signup_complete",
      {
        mcp_tool: mcpTool,
        mcp_run_id: mcpRunId,
        mcp_cta: mcpCta,
        restaurant_id: restaurant.id,
      },
      mcpRunId
    );
    await persistMcpSignupStartCookie(null);
  }

  if (prospectLeadId) {
    await clearProspectLeadCookie();
  }

  return {
    restaurantId: restaurant.id,
    workosOrganizationId: organization.id,
    subscriptionStatus: restaurant.subscription_status,
    onboardingCompleted: restaurant.onboarding_completed,
  };
}

async function getRestaurantRoutingState(appUserId: string): Promise<RestaurantRoutingState | null> {
  const supabase = createAdminClient();
  const { data: membership, error: membershipError } = await supabase
    .from("user_restaurants")
    .select(
      "restaurant_id, restaurants(subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
    )
    .eq("user_id", appUserId)
    .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }

  if (!membership) {
    return null;
  }

  const restaurant = Array.isArray(membership.restaurants)
    ? membership.restaurants[0]
    : membership.restaurants;

  return {
    restaurantId: membership.restaurant_id,
    subscriptionStatus: restaurant?.subscription_status ?? null,
    subscriptionPlan: restaurant?.subscription_plan ?? null,
    onboardingCompleted: restaurant?.onboarding_completed ?? null,
    installSource: restaurant?.install_source ?? null,
    cloverMerchantId: restaurant?.clover_merchant_id ?? null,
    orderingSiteType: restaurant?.ordering_site_type ?? null,
    orderingSiteConfig:
      (restaurant?.ordering_site_config as Record<string, unknown> | null) ?? null,
  };
}

function getRegisterRedirectTarget(signUpState: WorkOSAuthState) {
  const referralCode = signUpState.referralCode?.trim().toUpperCase();
  const cloverLaunchPath = signUpState.cloverLaunchPath?.trim();
  const params = new URLSearchParams();

  if (referralCode) {
    params.set("ref", referralCode);
  }

  if (cloverLaunchPath) {
    params.set("cloverLaunchPath", cloverLaunchPath);
  }

  const query = params.toString();
  return query ? `/register?${query}` : "/register";
}

export async function bootstrapWorkOSUser(
  user: User,
  state: WorkOSAuthState | null,
  options: BootstrapWorkOSUserOptions = {}
) {
  const {
    appUserId,
    user: hydratedUser,
    repairedExternalId,
  } = await ensureCanonicalAppUserIdentity(user);

  const signupState = state ?? {};
  const traceId = signupState.traceId || signupState.cloverTraceId || null;
  const flowSource = options.flowSource || "web_auth";
  logCloverReviewEvent("workos_bootstrap_entry", {
    traceId,
    flowSource,
    userId: hydratedUser.id,
    appUserId,
    repairedExternalId,
    state: summarizeWorkOSState(signupState),
  });
  const createdRestaurant = await ensureRestaurantForSignup(appUserId, hydratedUser, signupState);
  const shouldRefreshWorkOSSession = options.refreshWorkOSSession !== false;

  logCloverReviewEvent("workos_bootstrap_session_refresh_decision", {
    traceId,
    flowSource,
    shouldRefreshWorkOSSession,
    hasCreatedRestaurantOrganizationId: Boolean(createdRestaurant?.workosOrganizationId),
    repairedExternalId,
    hadExternalId: Boolean(user.externalId),
  });

  if (shouldRefreshWorkOSSession) {
    if (createdRestaurant?.workosOrganizationId) {
      await refreshSession({
        ensureSignedIn: true,
        organizationId: createdRestaurant.workosOrganizationId,
      });
    } else if (!user.externalId || repairedExternalId) {
      await refreshSession({
        ensureSignedIn: true,
      });
    }
  }

  const routingState = await getRestaurantRoutingState(appUserId);
  logCloverReviewEvent("workos_routing_state_loaded", {
    traceId,
    flowSource,
    appUserId,
    routingState: routingState
      ? {
          restaurantId: routingState.restaurantId,
          subscriptionStatus: routingState.subscriptionStatus,
          subscriptionPlan: routingState.subscriptionPlan,
          onboardingCompleted: routingState.onboardingCompleted,
          installSource: routingState.installSource,
          orderingSiteType: routingState.orderingSiteType,
          cloverMerchantId: routingState.cloverMerchantId,
          hasCloverAccessToken:
            typeof routingState.orderingSiteConfig?.clover_access_token === "string" &&
            routingState.orderingSiteConfig.clover_access_token.length > 0,
        }
      : null,
  });
  if (signupState.cloverLaunchPath) {
    logCloverReviewEvent("workos_bootstrap_redirect_decision", {
      traceId,
      flowSource,
      decision: "clover_launch",
      redirectTo: signupState.cloverLaunchPath,
      restaurantId: routingState?.restaurantId ?? null,
    });
    return {
      redirectTo: signupState.cloverLaunchPath,
      appUserId,
      restaurantId: routingState?.restaurantId,
    };
  }

  if (!routingState) {
    const redirectTo = getRegisterRedirectTarget(signupState);
    logCloverReviewEvent("workos_bootstrap_redirect_decision", {
      traceId,
      flowSource,
      decision: "register",
      redirectTo,
      restaurantId: null,
    });
    return {
      redirectTo,
      appUserId,
    };
  }

  const routingRestaurant = {
    id: routingState.restaurantId,
    subscription_status: routingState.subscriptionStatus,
    subscription_plan: routingState.subscriptionPlan,
    onboarding_completed: routingState.onboardingCompleted,
    install_source: routingState.installSource,
    ordering_site_type: routingState.orderingSiteType,
    ordering_site_config: routingState.orderingSiteConfig,
    clover_merchant_id:
      routingState.cloverMerchantId ||
      getRestaurantCloverMerchantId({
        ordering_site_config: routingState.orderingSiteConfig,
      }),
  };
  const redirectTo = getRestaurantRedirectTarget(routingRestaurant);
  logCloverReviewEvent(
    "workos_bootstrap_redirect_decision",
    {
      traceId,
      flowSource,
      decision: "restaurant_access_target",
      redirectTo,
      restaurant: summarizeRestaurantAccess(routingRestaurant),
    },
    redirectTo === "/subscribe" ? "warn" : "info"
  );

  return {
    redirectTo,
    appUserId,
    restaurantId: routingState.restaurantId,
  };
}

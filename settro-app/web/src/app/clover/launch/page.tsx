import { redirect } from "next/navigation";
import type { AppAuthUser } from "@/lib/auth/workos-user";
import { getCanonicalAppUserIdentity } from "@/lib/auth/workos-app-user";
import { createClient } from "@/lib/supabase/server";
import { normalizeCloverLaunchPath } from "@/lib/auth/workos-state-cookie";
import { buildCloverLaunchPathFromSearchParams } from "@/lib/clover-launch-context.mjs";
import { resolveExistingCloverLaunchTarget } from "@/lib/clover-launch-routing.mjs";
import {
  findRestaurantByCloverMerchantId,
  getCloverMarketplaceSupportEmail,
  loadUserRestaurantMemberships,
  parseCloverLaunchParams,
  resolveMarketplaceRestaurantForUser,
  restaurantNeedsCloverAuthorization,
} from "@/lib/clover-marketplace";
import { encodePosConnectState, parsePosConnectState } from "@/lib/pos-connect-state";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import {
  buildCloverAuthGateUrl,
  buildCloverBootstrapUrl,
} from "@/lib/clover-auth-paths";
import {
  appendCloverReviewTrace,
  getCloverReviewTraceIdFromSearchParams,
  logCloverReviewEvent,
  summarizeRestaurantAccess,
} from "@/lib/clover-review-logging";
import { getOrCreateCloverReviewTraceId } from "@/lib/clover-review-trace";

const CLOVER_REVIEW_RETURN_TO = "/demo?clover=connected";

function buildLaunchPath(
  searchParams: Record<string, string | string[] | undefined>
) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      value
        .filter((entry): entry is string => typeof entry === "string")
        .forEach((entry) => params.append(key, entry));
      continue;
    }

    if (typeof value === "string") {
      params.set(key, value);
    }
  }

  const path = params.toString()
    ? `/clover/launch?${params.toString()}`
    : "/clover/launch";

  return normalizeCloverLaunchPath(path);
}

function buildCloverCallbackState(args: {
  existingState: string | null;
  restaurantId: string;
  traceId: string;
  flow: "onboarding" | "reconnect" | "switch" | "marketplace_launch";
  returnTo: string;
}) {
  if (args.existingState) {
    try {
      const parsedState = parsePosConnectState(args.existingState);
      if (
        parsedState.provider === "clover" &&
        parsedState.restaurantId === args.restaurantId
      ) {
        return args.existingState;
      }
    } catch {
      // Hosted WorkOS return state is not a POS connect state. Fall through.
    }
  }

  return encodePosConnectState({
    restaurantId: args.restaurantId,
    provider: "clover",
    flow: args.flow,
    returnTo: args.returnTo,
    cloverTraceId: args.traceId,
  });
}

function tryParseExistingCloverConnectState(state: string | null) {
  if (!state) {
    return null;
  }

  try {
    const parsedState = parsePosConnectState(state);
    if (parsedState.provider !== "clover") {
      return null;
    }

    if (
      parsedState.flow !== "onboarding" &&
      parsedState.flow !== "reconnect" &&
      parsedState.flow !== "switch"
    ) {
      return null;
    }

    return parsedState;
  } catch {
    return null;
  }
}

function getExistingLaunchReturnLabel(flow: string) {
  return flow === "onboarding"
    ? "Return to Onboarding"
    : "Open Ordering Settings";
}

function renderBlocker(args: {
  title: string;
  description: string;
  details?: string;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  const supportEmail = getCloverMarketplaceSupportEmail();
  const primaryHref = args.primaryHref || `mailto:${supportEmail}`;
  const primaryLabel = args.primaryLabel || "Email Support";
  const secondaryHref = args.secondaryHref || "/dashboard";
  const secondaryLabel = args.secondaryLabel || "Open Dashboard";

  return (
    <div className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="rounded-3xl border border-border bg-surface p-8 shadow-sm">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-primary">
            Clover Launch
          </p>
          <h1 className="text-3xl font-display font-bold text-text-primary">
            {args.title}
          </h1>
          <p className="mt-4 text-base leading-7 text-text-secondary">
            {args.description}
          </p>
          {args.details ? (
            <div className="mt-6 rounded-2xl border border-border bg-background px-4 py-3 text-sm text-text-secondary">
              {args.details}
            </div>
          ) : null}

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={primaryHref}
              className="btn btn-primary"
            >
              {primaryLabel}
            </a>
            <a href={secondaryHref} className="btn btn-secondary">
              {secondaryLabel}
            </a>
          </div>

          <p className="mt-5 text-sm text-text-muted">
            Support:{" "}
            <a
              href={`mailto:${supportEmail}`}
              className="text-primary hover:underline"
            >
              {supportEmail}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default async function CloverLaunchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const launchParams = parseCloverLaunchParams(resolvedSearchParams);
  const launchPath =
    buildCloverLaunchPathFromSearchParams(resolvedSearchParams) ||
    buildLaunchPath(resolvedSearchParams);
  const traceId = await getOrCreateCloverReviewTraceId({
    traceId: getCloverReviewTraceIdFromSearchParams(resolvedSearchParams),
    searchParams: resolvedSearchParams,
  });

  logCloverReviewEvent("launch_entry", {
    traceId,
    launchPath,
    merchantId: launchParams.merchantId,
    clientId: launchParams.clientId,
    employeeId: launchParams.employeeId,
    hasCode: Boolean(launchParams.code),
    hasState: Boolean(launchParams.state),
    error: launchParams.error,
  });

  if (launchParams.error) {
    logCloverReviewEvent(
      "launch_error_from_clover",
      {
        traceId,
        merchantId: launchParams.merchantId,
        error: launchParams.error,
        errorDescription: launchParams.errorDescription,
      },
      "warn"
    );
    return renderBlocker({
      title: "We couldn't complete the Clover launch.",
      description:
        "Settro received an error from Clover before the connection could finish.",
      details: launchParams.errorDescription || launchParams.error,
    });
  }

  if (!launchParams.merchantId) {
    logCloverReviewEvent(
      "launch_missing_merchant_context",
      {
        traceId,
        launchPath,
      },
      "warn"
    );
    return renderBlocker({
      title: "Missing Clover merchant context",
      description:
        "This launch did not include the Clover merchant identifier that Settro needs to continue.",
      details:
        "Reopen the app from the Clover Merchant Dashboard or Clover App Market and try again.",
    });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const authUser = user as AppAuthUser | null;

  if (!authUser) {
    const redirectTo = buildCloverAuthGateUrl(launchPath, traceId);
    logCloverReviewEvent("launch_redirect_auth_gate", {
      traceId,
      launchPath,
      redirectTo,
      reason: "missing_auth_user",
    });
    redirect(redirectTo);
  }

  if (!authUser.externalId) {
    const redirectTo = buildCloverBootstrapUrl(launchPath, traceId);
    logCloverReviewEvent("launch_redirect_bootstrap", {
      traceId,
      launchPath,
      redirectTo,
      reason: "missing_external_id",
    });
    redirect(redirectTo);
  }

  const canonicalIdentity = await getCanonicalAppUserIdentity(authUser);
  if (canonicalIdentity.repairedExternalId) {
    const redirectTo = buildCloverBootstrapUrl(launchPath, traceId);
    logCloverReviewEvent("launch_redirect_bootstrap", {
      traceId,
      launchPath,
      redirectTo,
      reason: "repaired_external_id",
      appUserId: canonicalIdentity.appUserId,
    });
    redirect(redirectTo);
  }

  const existingLaunchTarget = resolveExistingCloverLaunchTarget({
    parsedState: tryParseExistingCloverConnectState(launchParams.state),
    memberships: await loadUserRestaurantMemberships(canonicalIdentity.appUserId),
    linkedRestaurantId:
      (await findRestaurantByCloverMerchantId(launchParams.merchantId))?.id || null,
  });

  logCloverReviewEvent("launch_existing_continuation_candidate", {
    traceId,
    merchantId: launchParams.merchantId,
    mode: existingLaunchTarget.mode,
    source:
      "source" in existingLaunchTarget ? existingLaunchTarget.source : null,
    restaurantId:
      "restaurantId" in existingLaunchTarget
        ? existingLaunchTarget.restaurantId
        : null,
    linkedRestaurantId:
      "linkedRestaurantId" in existingLaunchTarget
        ? existingLaunchTarget.linkedRestaurantId
        : null,
    flow: "flow" in existingLaunchTarget ? existingLaunchTarget.flow : null,
    reason:
      "reason" in existingLaunchTarget ? existingLaunchTarget.reason : null,
  });

  if (existingLaunchTarget.mode === "blocked_existing_user") {
    return renderBlocker({
      title: "Choose the restaurant inside Settro first.",
      description:
        "This account already owns multiple Settro restaurants, so Clover launch cannot safely guess which one should continue.",
      details:
        "Return to the correct restaurant's onboarding or ordering settings and restart the Clover connection there. Settro did not change any existing Clover link.",
      primaryHref: "/settings?tab=ordering",
      primaryLabel: "Open Ordering Settings",
      secondaryHref: `mailto:${getCloverMarketplaceSupportEmail()}`,
      secondaryLabel: "Email Support",
    });
  }

  if (existingLaunchTarget.mode === "conflict") {
    const returnTo =
      "returnTo" in existingLaunchTarget
        ? existingLaunchTarget.returnTo
        : "/settings?tab=ordering";
    const flow =
      "flow" in existingLaunchTarget
        ? existingLaunchTarget.flow
        : "reconnect";
    return renderBlocker({
      title: "This Clover merchant is already linked.",
      description:
        "That Clover merchant account is already connected to a different Settro restaurant.",
      details:
        "Settro did not overwrite the existing link. Return to the correct restaurant inside Settro and retry from there if needed.",
      primaryHref: returnTo,
      primaryLabel: getExistingLaunchReturnLabel(flow),
      secondaryHref: `mailto:${getCloverMarketplaceSupportEmail()}`,
      secondaryLabel: "Email Support",
    });
  }

  if (existingLaunchTarget.mode === "use_existing_restaurant") {
    const restaurant =
      "restaurant" in existingLaunchTarget
        ? existingLaunchTarget.restaurant
        : null;
    const flow =
      "flow" in existingLaunchTarget
        ? existingLaunchTarget.flow
        : "onboarding";
    const returnTo =
      "returnTo" in existingLaunchTarget
        ? existingLaunchTarget.returnTo
        : "/onboarding?step=5";
    const source =
      "source" in existingLaunchTarget
        ? existingLaunchTarget.source
        : "single_existing_restaurant";

    if (!restaurant) {
      return renderBlocker({
        title: "We couldn't recover the Clover continuation target.",
        description:
          "Settro could not safely identify which restaurant should continue this Clover connection.",
        details:
          "Return to onboarding or ordering settings and restart the Clover connection from the correct restaurant.",
        primaryHref: "/settings?tab=ordering",
        primaryLabel: "Open Ordering Settings",
        secondaryHref: `mailto:${getCloverMarketplaceSupportEmail()}`,
        secondaryLabel: "Email Support",
      });
    }

    if (launchParams.code) {
      const callbackUrl = new URL("/api/clover/callback", getAppBaseUrl());
      callbackUrl.searchParams.set("code", launchParams.code);
      callbackUrl.searchParams.set("merchant_id", launchParams.merchantId);
      callbackUrl.searchParams.set("cloverTrace", traceId);

      if (launchParams.clientId) {
        callbackUrl.searchParams.set("client_id", launchParams.clientId);
      }

      if (launchParams.employeeId) {
        callbackUrl.searchParams.set("employee_id", launchParams.employeeId);
      }

      callbackUrl.searchParams.set(
        "state",
        buildCloverCallbackState({
          existingState: launchParams.state,
          restaurantId: restaurant.id,
          traceId,
          flow,
          returnTo,
        })
      );

      logCloverReviewEvent("launch_forward_existing_callback", {
        traceId,
        merchantId: launchParams.merchantId,
        restaurantId: restaurant.id,
        flow,
        source,
        redirectTo: callbackUrl.toString(),
      });
      redirect(callbackUrl.toString());
    }

    if (restaurantNeedsCloverAuthorization(restaurant)) {
      const connectUrl = new URL("/api/clover/connect", getAppBaseUrl());
      connectUrl.searchParams.set("restaurant_id", restaurant.id);
      connectUrl.searchParams.set("flow", flow);
      connectUrl.searchParams.set("return_to", returnTo);
      connectUrl.searchParams.set("cloverTrace", traceId);
      logCloverReviewEvent("launch_redirect_existing_connect", {
        traceId,
        merchantId: launchParams.merchantId,
        restaurant: summarizeRestaurantAccess(restaurant),
        flow,
        source,
        redirectTo: connectUrl.toString(),
      });
      redirect(connectUrl.toString());
    }

    const targetUrl = new URL(returnTo, getAppBaseUrl());
    logCloverReviewEvent("launch_redirect_existing_return", {
      traceId,
      merchantId: launchParams.merchantId,
      restaurant: summarizeRestaurantAccess(restaurant),
      flow,
      source,
      redirectTo: targetUrl.toString(),
    });
    redirect(targetUrl.toString());
  }

  const resolution = await resolveMarketplaceRestaurantForUser(
    authUser,
    launchParams.merchantId,
    { traceId }
  );

  logCloverReviewEvent("launch_resolution", {
    traceId,
    merchantId: launchParams.merchantId,
    resolutionStatus: resolution.status,
    created: resolution.status === "ready" ? resolution.created : null,
    reason: resolution.status === "support_block" ? resolution.reason : null,
    restaurant:
      resolution.status === "ready"
        ? summarizeRestaurantAccess(resolution.restaurant)
        : null,
  });

  if (resolution.status === "support_block") {
    logCloverReviewEvent(
      "launch_support_block",
      {
        traceId,
        merchantId: launchParams.merchantId,
        reason: resolution.reason,
        restaurantId: resolution.restaurantId,
      },
      "warn"
    );
    if (resolution.reason === "merchant_linked_elsewhere") {
      return renderBlocker({
        title: "This Clover merchant is already linked.",
        description:
          "That Clover merchant account is already connected to a different Settro restaurant.",
        details:
          "For safety, Settro will not attach a second account automatically. Contact support to verify ownership and complete the link.",
      });
    }

    return renderBlocker({
      title: "This account already belongs to another restaurant.",
      description:
        "Settro found a different restaurant on your account before a Clover marketplace restaurant could be created.",
      details:
        "Version 1 of the Clover review flow does not self-serve multi-restaurant linking. Contact support and include the Clover merchant ID shown in the dashboard launch.",
    });
  }

  const { restaurant } = resolution;

  if (launchParams.code) {
    const callbackUrl = new URL("/api/clover/callback", getAppBaseUrl());
    callbackUrl.searchParams.set("code", launchParams.code);
    callbackUrl.searchParams.set("merchant_id", launchParams.merchantId);
    callbackUrl.searchParams.set("cloverTrace", traceId);

    if (launchParams.clientId) {
      callbackUrl.searchParams.set("client_id", launchParams.clientId);
    }

    if (launchParams.employeeId) {
      callbackUrl.searchParams.set("employee_id", launchParams.employeeId);
    }

    callbackUrl.searchParams.set(
      "state",
      buildCloverCallbackState({
        existingState: launchParams.state,
        restaurantId: restaurant.id,
        traceId,
        flow: "marketplace_launch",
        returnTo: CLOVER_REVIEW_RETURN_TO,
      })
    );

    logCloverReviewEvent("launch_forward_callback", {
      traceId,
      merchantId: launchParams.merchantId,
      restaurantId: restaurant.id,
      redirectTo: callbackUrl.toString(),
      hadIncomingState: Boolean(launchParams.state),
    });
    redirect(callbackUrl.toString());
  }

  if (restaurantNeedsCloverAuthorization(restaurant)) {
    const connectUrl = new URL("/api/clover/connect", getAppBaseUrl());
    connectUrl.searchParams.set("restaurant_id", restaurant.id);
    connectUrl.searchParams.set("flow", "marketplace_launch");
    connectUrl.searchParams.set("return_to", CLOVER_REVIEW_RETURN_TO);
    connectUrl.searchParams.set("cloverTrace", traceId);
    logCloverReviewEvent("launch_redirect_connect", {
      traceId,
      merchantId: launchParams.merchantId,
      restaurant: summarizeRestaurantAccess(restaurant),
      redirectTo: connectUrl.toString(),
    });
    redirect(connectUrl.toString());
  }

  const dashboardUrl = appendCloverReviewTrace(CLOVER_REVIEW_RETURN_TO, traceId);
  logCloverReviewEvent("launch_redirect_dashboard", {
    traceId,
    merchantId: launchParams.merchantId,
    restaurant: summarizeRestaurantAccess(restaurant),
    redirectTo: dashboardUrl,
  });
  redirect(dashboardUrl);
}

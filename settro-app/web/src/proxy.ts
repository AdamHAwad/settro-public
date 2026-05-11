import { authkit, handleAuthkitHeaders } from "@workos-inc/authkit-nextjs";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ALLOWED_IPS,
  verifyAdminSessionInProxy,
} from "@/lib/auth/proxy-admin-session";
import {
  getClientIp,
  getRouteFlags,
  shouldBypassIpWhitelist,
} from "@/lib/auth/proxy-routing";
import {
  getRestaurantRedirectTarget,
  type RestaurantAccessRecord,
  unwrapRelatedRestaurant,
} from "@/lib/restaurant-access";
import {
  appendCloverReviewTrace,
  getCloverReviewTraceIdFromSearchParams,
  logCloverReviewEvent,
  normalizeCloverReviewTraceId,
  summarizeRestaurantAccess,
} from "@/lib/clover-review-logging";
import { getCloverLaunchRescuePath } from "@/lib/clover-launch-context.mjs";

function getProxyTraceId(request: NextRequest) {
  return (
    getCloverReviewTraceIdFromSearchParams(request.nextUrl.searchParams) ||
    normalizeCloverReviewTraceId(
      request.cookies.get("settro-clover-review-trace")?.value
    )
  );
}

function logProxyAccessDecision(args: {
  request: NextRequest;
  traceId: string | null;
  decision: string;
  redirectTo?: string | null;
  restaurant?: RestaurantAccessRecord | null;
  reason?: string | null;
  userExternalId?: string | null;
}) {
  logCloverReviewEvent(
    "proxy_access_decision",
    {
      traceId: args.traceId,
      pathname: args.request.nextUrl.pathname,
      decision: args.decision,
      redirectTo: args.redirectTo || null,
      reason: args.reason || null,
      userExternalId: args.userExternalId || null,
      restaurant: summarizeRestaurantAccess(args.restaurant),
    },
    args.redirectTo === "/subscribe" ? "warn" : "info"
  );
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const traceId = getProxyTraceId(request);
  const rescuePath = getCloverLaunchRescuePath({
    method: request.method,
    pathname,
    searchParams: request.nextUrl.searchParams,
  });
  const { session, headers, authorizationUrl } = await authkit(request, {
    eagerAuth: true,
  });

  if (ALLOWED_IPS.length > 0 && !shouldBypassIpWhitelist(pathname)) {
    const clientIp = getClientIp(request);

    if (!ALLOWED_IPS.includes(clientIp)) {
      return handleAuthkitHeaders(request, headers, {
        redirect: new URL("/maintenance", request.url),
      });
    }
  }

  if (pathname.startsWith("/admin")) {
    const adminSessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE);
    const isAdminLoginPage = pathname === "/admin/login";
    const hasValidSession = adminSessionCookie?.value
      ? await verifyAdminSessionInProxy(adminSessionCookie.value)
      : false;

    if (!isAdminLoginPage && !hasValidSession) {
      return handleAuthkitHeaders(request, headers, {
        redirect: new URL("/admin/login", request.url),
      });
    }

    if (isAdminLoginPage && hasValidSession) {
      return handleAuthkitHeaders(request, headers, {
        redirect: new URL("/admin", request.url),
      });
    }

    return handleAuthkitHeaders(request, headers);
  }

  if (rescuePath) {
    const redirectTo = appendCloverReviewTrace(rescuePath, traceId);
    logCloverReviewEvent(
      "proxy_clover_launch_rescue_redirect",
      {
        traceId,
        pathname,
        redirectTo,
        searchParams: request.nextUrl.searchParams.toString(),
      },
      "warn"
    );
    return handleAuthkitHeaders(request, headers, {
      redirect: new URL(redirectTo, request.url),
    });
  }

  const {
    isProtectedPath,
    isAuthPath,
    isOnboardingPath,
    isSubscribePath,
    needsUserCheck,
  } = getRouteFlags(pathname);

  if (!needsUserCheck) {
    return handleAuthkitHeaders(request, headers);
  }

  if (isProtectedPath && !session.user && authorizationUrl) {
    logProxyAccessDecision({
      request,
      traceId,
      decision: "redirect_authorization_url",
      redirectTo: authorizationUrl.toString(),
      reason: "protected_path_requires_auth",
    });
    return handleAuthkitHeaders(request, headers, {
      redirect: authorizationUrl,
    });
  }

  if (isProtectedPath && !session.user) {
    const redirectTo = appendCloverReviewTrace("/login", traceId);
    logProxyAccessDecision({
      request,
      traceId,
      decision: "redirect_login",
      redirectTo,
      reason: "protected_path_requires_auth",
    });
    return handleAuthkitHeaders(request, headers, {
      redirect: new URL(redirectTo, request.url),
    });
  }

  if (session.user && !session.user.externalId && pathname !== "/auth/bootstrap") {
    const redirectTo = appendCloverReviewTrace("/auth/bootstrap", traceId);
    logProxyAccessDecision({
      request,
      traceId,
      decision: "redirect_bootstrap",
      redirectTo,
      reason: "missing_external_id",
      userExternalId: session.user.externalId || null,
    });
    return handleAuthkitHeaders(request, headers, {
      redirect: new URL(redirectTo, request.url),
    });
  }

  if (isProtectedPath && session.user) {
    return handleAuthkitHeaders(request, headers);
  }

  if (session.user?.externalId && (isAuthPath || isOnboardingPath || isSubscribePath)) {
    const useLocalWorkOSBridge = process.env.SETTRO_LOCAL_WORKOS_ADMIN_BRIDGE === "true";
    const supabase = useLocalWorkOSBridge
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!
        )
      : createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            accessToken: async () => session.accessToken ?? null,
          }
        );

    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select(
        "restaurant_id, restaurants(id, onboarding_completed, subscription_status, subscription_plan, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
      )
      .eq("user_id", session.user.externalId)
      .maybeSingle();

    if (userRestaurant) {
      const restaurant = unwrapRelatedRestaurant(
        (userRestaurant as unknown as {
          restaurants:
            | {
                id: string;
                onboarding_completed: boolean | null;
                subscription_status: string | null;
                subscription_plan: string | null;
                install_source: string | null;
                ordering_site_type: string | null;
                ordering_site_config: unknown;
                clover_merchant_id: string | null;
              }
            | {
                id: string;
                onboarding_completed: boolean | null;
                subscription_status: string | null;
                subscription_plan: string | null;
                install_source: string | null;
                ordering_site_type: string | null;
                ordering_site_config: unknown;
                clover_merchant_id: string | null;
              }[]
            | null;
        }).restaurants
      );
      const accessTarget = getRestaurantRedirectTarget(restaurant);
      const tracedAccessTarget = appendCloverReviewTrace(accessTarget, traceId);

      logProxyAccessDecision({
        request,
        traceId,
        decision: "restaurant_access_target",
        redirectTo: accessTarget,
        reason: isAuthPath
          ? "auth_path_with_existing_restaurant"
          : isSubscribePath
            ? "subscribe_path_guard"
            : isOnboardingPath
              ? "onboarding_path_guard"
              : "other",
        userExternalId: session.user.externalId,
        restaurant,
      });

      if (isAuthPath) {
        return handleAuthkitHeaders(request, headers, {
          redirect: new URL(tracedAccessTarget, request.url),
        });
      }

      if (isSubscribePath && accessTarget !== "/subscribe") {
        return handleAuthkitHeaders(request, headers, {
          redirect: new URL(tracedAccessTarget, request.url),
        });
      }

      if (isOnboardingPath && accessTarget !== "/onboarding") {
        return handleAuthkitHeaders(request, headers, {
          redirect: new URL(tracedAccessTarget, request.url),
        });
      }
    } else {
      if (isAuthPath && (pathname === "/register" || pathname === "/forgot-password")) {
        logProxyAccessDecision({
          request,
          traceId,
          decision: "allow_auth_path_without_restaurant",
          reason: "no_restaurant_membership",
          userExternalId: session.user.externalId,
        });
        return handleAuthkitHeaders(request, headers);
      }

      if (isAuthPath || isOnboardingPath || isSubscribePath) {
        const redirectTo = appendCloverReviewTrace("/register", traceId);
        logProxyAccessDecision({
          request,
          traceId,
          decision: "redirect_register",
          redirectTo,
          reason: "no_restaurant_membership",
          userExternalId: session.user.externalId,
        });
        return handleAuthkitHeaders(request, headers, {
          redirect: new URL(redirectTo, request.url),
        });
      }
    }
  } else if (isAuthPath && session.user) {
    const redirectTo = appendCloverReviewTrace("/dashboard", traceId);
    logProxyAccessDecision({
      request,
      traceId,
      decision: "redirect_dashboard",
      redirectTo,
      reason: "authenticated_user_without_external_id_guard_bypassed",
      userExternalId: session.user.externalId || null,
    });
    return handleAuthkitHeaders(request, headers, {
      redirect: new URL(redirectTo, request.url),
    });
  }

  return handleAuthkitHeaders(request, headers);
}

export const config = {
  matcher: [
    "/((?!monitoring|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

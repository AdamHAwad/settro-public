import { withAuth } from "@workos-inc/authkit-nextjs";
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { bootstrapWorkOSUser } from "@/lib/auth/workos-bootstrap";
import { consumeWorkOSStateCookie } from "@/lib/auth/workos-state-cookie";
import {
  appendMobileAuthCallbackParams,
  normalizeMobileAuthCallbackTarget,
} from "@/lib/auth/mobile-callback-target.mjs";

function redirectToMobileCallback(
  callbackTarget: string,
  params: Record<string, string | null | undefined>
) {
  return NextResponse.redirect(
    appendMobileAuthCallbackParams(callbackTarget, params),
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

function invalidCallbackResponse(message: string) {
  return new NextResponse(message, {
    status: 400,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

function buildUnsupportedStateDescription(redirectTo: string | undefined) {
  if (!redirectTo) {
    return "This account does not have an active restaurant project for Studio Mobile.";
  }

  if (redirectTo === "/subscribe" || redirectTo.startsWith("/subscribe?")) {
    return "Studio Mobile only supports restaurants with an active Settro subscription.";
  }

  if (redirectTo === "/register" || redirectTo.startsWith("/register?")) {
    return "Studio Mobile only supports restaurants that have already completed Settro account setup.";
  }

  return "This account state is not supported in Studio Mobile yet.";
}

export async function GET(request: NextRequest) {
  const auth = await withAuth({ ensureSignedIn: true });
  const state = await consumeWorkOSStateCookie();
  const callbackTarget = normalizeMobileAuthCallbackTarget(
    request.nextUrl.searchParams.get("callbackTarget") || state?.callbackTarget
  );

  if (!callbackTarget) {
    return invalidCallbackResponse(
      "Missing a valid mobile callback target for native sign-in."
    );
  }

  try {
    const result = await bootstrapWorkOSUser(auth.user, state);

    if (!result.restaurantId) {
      return redirectToMobileCallback(callbackTarget, {
        error: "unsupported_account_state",
        error_description: buildUnsupportedStateDescription(result.redirectTo),
      });
    }

    const accessToken =
      typeof auth.accessToken === "string" ? auth.accessToken.trim() : "";

    if (!accessToken) {
      return redirectToMobileCallback(callbackTarget, {
        error: "missing_access_token",
        error_description: "WorkOS completed without returning an access token.",
      });
    }

    return redirectToMobileCallback(callbackTarget, {
      access_token: accessToken,
      restaurant_id: result.restaurantId,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Mobile auth bootstrap failed", error);

    return redirectToMobileCallback(callbackTarget, {
      error: "mobile_auth_bootstrap_failed",
      error_description:
        error instanceof Error
          ? error.message
          : "Failed to complete native sign-in.",
    });
  }
}

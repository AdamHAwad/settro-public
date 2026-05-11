import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { getSocialOauthPendingSession } from "@/lib/social-oauth-pending-sessions";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const { data: membership } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!membership?.restaurant_id) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const { id } = await context.params;
    const pendingSession = await getSocialOauthPendingSession({
      id,
      restaurantId: membership.restaurant_id,
    });

    return NextResponse.json(
      {
        id: pendingSession.id,
        provider: pendingSession.provider,
        expiresAt: pendingSession.expiresAt,
        callbackTarget: pendingSession.callbackTarget,
        candidatePages: pendingSession.candidatePages.map((page) => ({
          id: page.id,
          name: page.name,
        })),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    const code =
      typeof (error as { code?: unknown } | null)?.code === "string"
        ? String((error as { code?: string }).code)
        : "facebook_pending_session_failed";
    const status =
      code === "pending_session_not_found" || code === "pending_session_expired"
        ? 404
        : 500;
    return errorResponse(
      "Failed to load pending Facebook Page selection",
      status,
      code
    );
  }
}

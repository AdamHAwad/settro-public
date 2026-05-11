import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import { fetchFacebookPageReadback } from "@/lib/facebook-connection";

interface FacebookReadbackPayload {
  page: {
    id: string;
    name: string;
  };
  videos: Array<{
    id: string;
    description: string | null;
    updatedTime: string;
  }>;
}

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!userRestaurant?.restaurant_id) {
      return errorResponse(
        "Restaurant not found",
        404,
        "restaurant_not_found"
      );
    }

    const { data: restaurant } = await supabase
      .from("restaurants")
      .select(
        "facebook_page_id, facebook_page_access_token, facebook_page_name"
      )
      .eq("id", userRestaurant.restaurant_id)
      .single();

    if (!restaurant?.facebook_page_id || !restaurant?.facebook_page_access_token) {
      return errorResponse(
        "Facebook Page is not connected.",
        404,
        "facebook_not_connected"
      );
    }

    const readback = (await fetchFacebookPageReadback({
      pageId: restaurant.facebook_page_id,
      pageAccessToken: restaurant.facebook_page_access_token,
      limit: 5,
    })) as FacebookReadbackPayload;

    return NextResponse.json(
      {
        page: {
          id: readback.page.id,
          name:
            String(readback.page.name || "").trim() ||
            String(restaurant.facebook_page_name || "").trim() ||
            readback.page.id,
        },
        videos: readback.videos.map((video) => ({
          id: video.id,
          description: video.description,
          updatedTime: video.updatedTime,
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
    console.error("Error loading Facebook readback:", error);

    const status =
      typeof (error as { status?: unknown } | null)?.status === "number"
        ? Number((error as { status?: number }).status)
        : 500;
    const code =
      typeof (error as { code?: unknown } | null)?.code === "string"
        ? String((error as { code?: string }).code)
        : "facebook_readback_failed";
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load Facebook Page readback.";

    return errorResponse(message, status, code);
  }
}

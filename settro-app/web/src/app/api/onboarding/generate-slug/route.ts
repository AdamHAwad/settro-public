import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { ensureRestaurantWebsiteSlug } from "@/lib/restaurant-website-slug.mjs";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      body?.restaurantId
    );

    if (!membership?.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const admin = createAdminClient();
    const restaurantId = membership.restaurantId;
    const result = await ensureRestaurantWebsiteSlug(admin, restaurantId);

    return NextResponse.json({
      slug: result.slug,
      alreadyExists: result.alreadyExists,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Generate slug error:", error);
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "restaurant_not_found"
    ) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Failed to generate slug" },
      { status: 500 }
    );
  }
}

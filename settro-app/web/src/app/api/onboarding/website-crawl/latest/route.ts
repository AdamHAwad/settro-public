import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import {
  normalizeWebsiteCrawlPurpose,
  serializeWebsiteCrawlJob,
  websiteCrawlResultCutoffIso,
} from "@/lib/website-crawl";
import * as Sentry from "@sentry/nextjs";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      searchParams.get("restaurantId")
    );

    if (!membership?.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const purpose = normalizeWebsiteCrawlPurpose(
      searchParams.get("purpose") || "activation_assets"
    );
    const admin = createAdminClient();
    const { data: job, error } = await admin
      .from("website_crawl_jobs")
      .select("*")
      .eq("restaurant_id", membership.restaurantId)
      .eq("purpose", purpose)
      .neq("status", "cancelled")
      .gte("created_at", websiteCrawlResultCutoffIso())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!job) {
      return NextResponse.json(
        { error: "Website crawl job not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(serializeWebsiteCrawlJob(job), {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load latest website crawl",
      },
      { status: 500 }
    );
  }
}

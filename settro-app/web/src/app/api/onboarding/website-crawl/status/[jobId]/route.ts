import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { serializeWebsiteCrawlJob } from "@/lib/website-crawl";
import * as Sentry from "@sentry/nextjs";

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId } = await context.params;
    const admin = createAdminClient();
    const { data: job } = await admin
      .from("website_crawl_jobs")
      .select("*")
      .eq("id", jobId)
      .maybeSingle();

    if (!job?.restaurant_id) {
      return NextResponse.json(
        { error: "Website crawl job not found" },
        { status: 404 }
      );
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      String(job.restaurant_id)
    );

    if (!membership?.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found" },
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
            : "Failed to load website crawl status",
      },
      { status: 500 }
    );
  }
}

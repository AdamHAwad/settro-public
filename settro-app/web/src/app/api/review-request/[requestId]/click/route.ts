import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

/**
 * POST /api/review-request/[requestId]/click
 * Track when a user clicks a review link.
 *
 * This is a public endpoint - used by customers clicking review links.
 */
async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  try {
    const { requestId } = await params;

    // Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(requestId)) {
      return NextResponse.json(
        { error: "Invalid request ID format" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Update the review request to mark as clicked
    const { data: reviewRequest, error } = await supabase
      .from("review_requests")
      .update({
        clicked_at: new Date().toISOString(),
        status: "clicked",
      })
      .eq("id", requestId)
      .eq("status", "sent") // Only update if not already clicked
      .select("id, review_url")
      .single();

    if (error) {
      // If no rows matched, it might already be clicked or not exist
      if (error.code === "PGRST116") {
        // Still return success - idempotent operation
        return NextResponse.json({ success: true });
      }
      console.error("Error updating review request:", error);
      return NextResponse.json(
        { error: "Failed to track click" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      reviewUrl: reviewRequest?.review_url,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error tracking review click:", error);
    return NextResponse.json(
      { error: "Failed to track click" },
      { status: 500 }
    );
  }
}

// Export handler with rate limiting applied (public endpoint - 20 req/min)
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handlePOST(request, context);
}

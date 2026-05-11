import { createAdminClient } from "@/lib/supabase/admin";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";
import crypto from "node:crypto";

function generateReviewToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

function buildGoogleReviewUrl({
  googlePlaceId,
  googleReviewUrl,
}: {
  googlePlaceId: string | null;
  googleReviewUrl: string | null;
}): string | null {
  const placeId = String(googlePlaceId || "").trim();
  if (placeId) {
    return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
  }

  const directUrl = String(googleReviewUrl || "").trim();
  return directUrl || null;
}

/**
 * GET /api/feedback/[orderId]
 * Fetch order details for feedback form.
 *
 * This is a public endpoint - the orderId acts as the token for authentication.
 */
async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await params;

    // Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(orderId)) {
      return NextResponse.json(
        { error: "Invalid order ID format" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Check if feedback already submitted
    const { data: existingFeedback } = await supabase
      .from("order_feedback")
      .select("id, rating")
      .eq("order_id", orderId)
      .single();

    if (existingFeedback) {
      return NextResponse.json({
        alreadySubmitted: true,
        rating: existingFeedback.rating,
      });
    }

    // Find completed order
    const { data: order, error } = await supabase
      .from("orders")
      .select(
        `
        id,
        status,
        completed_at,
        customer_name,
        restaurants (
          id,
          name
        )
      `
      )
      .eq("id", orderId)
      .eq("status", "completed")
      .single();

    if (error || !order) {
      return NextResponse.json(
        { error: "Order not found or not eligible for feedback" },
        { status: 404 }
      );
    }

    // Supabase returns joined relations - handle both array and single object
    const restaurantData = order.restaurants;
    const restaurant = Array.isArray(restaurantData)
      ? (restaurantData[0] as { id: string; name: string } | undefined)
      : (restaurantData as { id: string; name: string } | null);

    return NextResponse.json({
      orderId: order.id,
      restaurantName: restaurant?.name || "Restaurant",
      customerName: order.customer_name,
      completedAt: order.completed_at,
      alreadySubmitted: false,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error fetching order for feedback:", error);
    return NextResponse.json(
      { error: "Failed to fetch order details" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/feedback/[orderId]
 * Submit feedback rating for a completed order.
 *
 * This is a public endpoint - the orderId acts as the token for authentication.
 */
async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await params;
    const body = await request.json();
    const { rating, comment } = body;

    // Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(orderId)) {
      return NextResponse.json(
        { error: "Invalid order ID format" },
        { status: 400 }
      );
    }

    // Validate rating
    if (typeof rating !== "number" || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Rating must be a number between 1 and 5" },
        { status: 400 }
      );
    }

    // Validate comment length if provided
    if (comment && typeof comment === "string" && comment.length > 1000) {
      return NextResponse.json(
        { error: "Comment must be 1000 characters or less" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Find completed order with restaurant and contact info
    const { data: order, error } = await supabase
      .from("orders")
      .select(
        `
        id,
        restaurant_id,
        contact_id,
        status,
        restaurants (
          id,
          name,
          staff_notification_targets,
          google_review_url,
          google_place_id
        )
      `
      )
      .eq("id", orderId)
      .eq("status", "completed")
      .single();

    if (error || !order) {
      return NextResponse.json(
        { error: "Order not found or not eligible for feedback" },
        { status: 404 }
      );
    }

    // Check if feedback already exists
    const { data: existingFeedback } = await supabase
      .from("order_feedback")
      .select("id")
      .eq("order_id", orderId)
      .single();

    if (existingFeedback) {
      return NextResponse.json(
        { error: "Feedback has already been submitted for this order" },
        { status: 409 }
      );
    }

    // Insert feedback
    const { data: insertedFeedback, error: insertError } = await supabase
      .from("order_feedback")
      .insert({
        order_id: orderId,
        restaurant_id: order.restaurant_id,
        contact_id: order.contact_id,
        rating: Math.round(rating),
        comment: comment?.trim() || null,
      })
      .select("id")
      .single();

    if (insertError || !insertedFeedback) {
      console.error("Error inserting feedback:", insertError);
      return NextResponse.json(
        { error: "Failed to submit feedback" },
        { status: 500 }
      );
    }

    // Update feedback request record if exists
    await supabase
      .from("feedback_requests")
      .update({ feedback_received_at: new Date().toISOString() })
      .eq("order_id", orderId);

    // If rating is 3 or below, send alert to restaurant owner
    if (rating <= 3) {
      // Log a low rating alert event
      await supabase.from("events").insert({
        restaurant_id: order.restaurant_id,
        contact_id: order.contact_id,
        type: "staff_notified",
        payload: {
          notification_type: "low_rating_alert",
          order_id: orderId,
          rating: rating,
          comment: comment?.trim() || null,
        },
        idempotency_key: `low_rating_alert_${orderId}`,
      });
    }

    // Supabase returns joined relations - handle both array and single object
    const restaurantData = order.restaurants;
    const restaurant = Array.isArray(restaurantData)
      ? (restaurantData[0] as {
          name: string;
          google_place_id: string | null;
          google_review_url: string | null;
        } | undefined)
      : (restaurantData as {
          name: string;
          google_place_id: string | null;
          google_review_url: string | null;
        } | null);

    // For 5-star ratings, create review requests and return review URLs
    let reviewLinks: { platform: string; url: string }[] = [];
    if (rating === 5 && restaurant) {
      const reviewUrl = buildGoogleReviewUrl({
        googlePlaceId: restaurant.google_place_id,
        googleReviewUrl: restaurant.google_review_url,
      });

      if (reviewUrl) {
        const token = generateReviewToken();
        const { data: reviewRequest, error: reviewRequestError } = await supabase
          .from("review_requests")
          .insert({
            order_id: orderId,
            feedback_id: insertedFeedback.id,
            restaurant_id: order.restaurant_id,
            contact_id: order.contact_id,
            platform: "google",
            review_url: reviewUrl,
            token,
            status: "sent",
          })
          .select("token, review_url")
          .single();

        if (reviewRequestError) {
          // Log error but don't fail the request - feedback was already saved
          console.error("Error creating review requests:", reviewRequestError);
        } else if (reviewRequest?.token) {
          reviewLinks.push({
            platform: "google",
            url: `${getBackendApiBaseUrl()}/review/${reviewRequest.token}`,
          });
        } else {
          reviewLinks.push({
            platform: "google",
            url: reviewUrl,
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: "Thank you for your feedback!",
      restaurantName: restaurant?.name,
      // Include review links for 5-star ratings
      ...(rating === 5 &&
        reviewLinks.length > 0 && {
          reviewRequest: {
            message: `We're thrilled you had a great experience! Would you mind leaving us a Google review?`,
            links: reviewLinks,
          },
        }),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error submitting feedback:", error);
    return NextResponse.json(
      { error: "Failed to submit feedback" },
      { status: 500 }
    );
  }
}

// Export handlers with rate limiting applied (public endpoints - 20 req/min)
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handleGET(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handlePOST(request, context);
}

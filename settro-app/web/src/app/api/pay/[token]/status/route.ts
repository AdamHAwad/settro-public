import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { createSafeErrorLog } from "@/lib/pci-compliance";
import * as Sentry from "@sentry/nextjs";

/**
 * GET /api/pay/[token]/status
 * Poll order status for payment form.
 *
 * This is a public endpoint - the payment token itself is the authentication.
 * Frontend polls this to detect:
 * - When order is complete
 * - When order has failed
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const supabase = createAdminClient();

    // Find order by payment token or by the order ID stored in a cookie/header
    // First try by payment_token (before payment submitted)
    let order = null;

    const { data: orderByToken } = await supabase
      .from("orders")
      .select("id, status, estimated_pickup_time")
      .eq("payment_token", token)
      .single();

    if (orderByToken) {
      order = orderByToken;
    } else {
      // Payment was submitted (token cleared), try to find by the token pattern
      // The token is stored in payment_submitted_token or we need another approach
      // For now, we'll need to pass orderId in the request after initial payment
      const orderId = request.nextUrl.searchParams.get("orderId");

      if (orderId) {
        const { data: orderById } = await supabase
          .from("orders")
          .select("id, status, estimated_pickup_time")
          .eq("id", orderId)
          .single();

        order = orderById;
      }
    }

    if (!order) {
      return NextResponse.json(
        { error: "Order not found" },
        { status: 404 }
      );
    }

    // Map internal status to frontend-friendly status
    let frontendStatus: string;

    switch (order.status) {
      case "payment_pending":
        frontendStatus = "payment_pending";
        break;
      case "placing":
        frontendStatus = "placing";
        break;
      case "completed":
        frontendStatus = "completed";
        break;
      case "failed":
      case "cancelled":
        frontendStatus = "failed";
        break;
      default:
        frontendStatus = order.status;
    }

    return NextResponse.json({
      status: frontendStatus,
      orderId: order.id,
      estimatedPickupTime: order.estimated_pickup_time ?? null,
    });
  } catch (error) {
    Sentry.captureException(error);
    // PCI-DSS: Use safe error logging
    const safeError = createSafeErrorLog(error);
    console.error("Error fetching order status:", safeError.message);
    return NextResponse.json(
      { error: "Failed to fetch order status" },
      { status: 500 }
    );
  }
}

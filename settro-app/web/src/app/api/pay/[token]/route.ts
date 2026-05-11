import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { createSafeErrorLog } from "@/lib/pci-compliance";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import {
  restoreConversationWaitingPaymentIfPending,
  setConversationPlacingOrder,
} from "@/lib/payment-conversation-state";
import * as Sentry from "@sentry/nextjs";

type BillingAddressPayload = {
  addressLine1?: string;
  addressLine2?: string;
  locality?: string;
  administrativeDistrictLevel1?: string;
  postalCode?: string;
  country?: string;
};

function makeRequestId(): string {
  try {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  { timeoutMs, requestId }: { timeoutMs: number; requestId: string }
): Promise<{ resp: Response; data: any }> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const data = await resp.json().catch(() => null);
    return { resp, data };
  } catch (err: any) {
    const isAbort = err?.name === "AbortError";
    const wrapped = new Error(isAbort ? `Upstream request timed out after ${timeoutMs}ms` : `Upstream request failed: ${err?.message || "unknown"}`);
    (wrapped as any).requestId = requestId;
    (wrapped as any).cause = err;
    (wrapped as any).isTimeout = Boolean(isAbort);
    throw wrapped;
  } finally {
    clearTimeout(t);
  }
}

function normalizeSquareBillingAddress(input: unknown): BillingAddressPayload | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const toStringOrNull = (raw: unknown): string | null => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = toStringOrNull(value.addressLine1);
  const addressLine2 = toStringOrNull(value.addressLine2);
  const locality = toStringOrNull(value.locality) || toStringOrNull(value.city);
  const administrativeDistrictLevel1 =
    toStringOrNull(value.administrativeDistrictLevel1) || toStringOrNull(value.state);
  const postalCode = toStringOrNull(value.postalCode);
  const country = (toStringOrNull(value.country) || toStringOrNull(value.countryCode) || "").toUpperCase() || null;

  const normalized: BillingAddressPayload = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(addressLine2 ? { addressLine2 } : {}),
    ...(locality ? { locality } : {}),
    ...(administrativeDistrictLevel1 ? { administrativeDistrictLevel1 } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };

  return Object.keys(normalized).length > 0 ? normalized : null;
}

function normalizeCloverBillingAddress(input: unknown): BillingAddressPayload | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const toStringOrNull = (raw: unknown): string | null => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = toStringOrNull(value.addressLine1) || toStringOrNull(value.address_line1);
  const addressLine2 = toStringOrNull(value.addressLine2) || toStringOrNull(value.address_line2);
  const locality = toStringOrNull(value.locality) || toStringOrNull(value.city);
  const administrativeDistrictLevel1 =
    toStringOrNull(value.administrativeDistrictLevel1) || toStringOrNull(value.state);
  const postalCode = toStringOrNull(value.postalCode) || toStringOrNull(value.address_zip);
  const country = (toStringOrNull(value.country) || toStringOrNull(value.countryCode) || "").toUpperCase() || null;

  const normalized: BillingAddressPayload = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(addressLine2 ? { addressLine2 } : {}),
    ...(locality ? { locality } : {}),
    ...(administrativeDistrictLevel1 ? { administrativeDistrictLevel1 } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };

  return Object.keys(normalized).length > 0 ? normalized : null;
}

/**
 * GET /api/pay/[token]
 * Fetch order details for payment form.
 *
 * This is a public endpoint - the payment token itself is the authentication.
 * We use the admin client to avoid cookie dependencies that can fail on mobile
 * browsers (especially Safari with ITP restrictions).
 */
async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const supabase = createAdminClient();

    // Find order by payment token
    const { data: order, error } = await supabase
      .from("orders")
      .select(`
        id,
        cart_summary,
        total_cents,
        payment_token_expires_at,
        status,
        fulfillment_type,
        conversation_id,
        restaurants (
          name,
          ordering_site_type,
          ordering_site_config
        )
      `)
      .eq("payment_token", token)
      .eq("status", "payment_pending")
      .single();

    if (error || !order) {
      return NextResponse.json(
        { error: "Order not found or payment link expired" },
        { status: 404 }
      );
    }

    // Check if token is expired
    if (new Date(order.payment_token_expires_at) < new Date()) {
      return NextResponse.json(
        { error: "Payment link has expired" },
        { status: 404 }
      );
    }

    // Parse cart summary
    const cartSummary = order.cart_summary as {
      items?: Array<{ name: string; quantity: number; price_cents: number }>;
      subtotal_cents?: number;
      tax_cents?: number;
      total_cents?: number;
    } | null;

    // Supabase returns joined relations - handle both array and single object
    const restaurantData = order.restaurants;
    const restaurant = Array.isArray(restaurantData)
      ? restaurantData[0] as { name: string; ordering_site_type?: string | null; ordering_site_config?: unknown } | undefined
      : restaurantData as { name: string; ordering_site_type?: string | null; ordering_site_config?: unknown } | null;

    const orderingSiteType =
      typeof restaurant?.ordering_site_type === "string"
        ? restaurant.ordering_site_type
        : null;
    const orderingSiteConfig = (restaurant?.ordering_site_config as Record<string, unknown>) || {};

    // Fetch conversation channel separately to determine if phone is needed
    let channel = "sms";
    if (order.conversation_id) {
      const { data: conv } = await supabase
        .from("conversations")
        .select("channel")
        .eq("id", order.conversation_id)
        .single();
      if (conv?.channel) {
        channel = conv.channel;
      }
    }

    return NextResponse.json({
      orderId: order.id,
      restaurantName: restaurant?.name || "Restaurant",
      items: cartSummary?.items || [],
      subtotal_cents: cartSummary?.subtotal_cents || 0,
      tax_cents: cartSummary?.tax_cents || 0,
      total_cents: order.total_cents || cartSummary?.total_cents || 0,
      fulfillment_type: order.fulfillment_type || "pickup",
      requires_phone: channel === "instagram" || channel === "facebook",
      ordering_site_type: orderingSiteType,
      square: orderingSiteType === "square" ? {
        app_id: process.env.NEXT_PUBLIC_SQUARE_APP_ID || null,
        location_id: String(orderingSiteConfig.square_location_id || ""),
        environment: String(process.env.SQUARE_ENVIRONMENT || "production"),
      } : null,
      clover: orderingSiteType === "clover" ? {
        merchant_id: typeof orderingSiteConfig.clover_merchant_id === "string" ? orderingSiteConfig.clover_merchant_id : "",
        api_access_key: typeof orderingSiteConfig.clover_api_access_key === "string" ? orderingSiteConfig.clover_api_access_key : "",
        environment: String(process.env.CLOVER_ENVIRONMENT || "production"),
        apple_pay_session_identifier:
          typeof process.env.CLOVER_APP_ID === "string" && process.env.CLOVER_APP_ID.trim().length > 0
            ? process.env.CLOVER_APP_ID.trim()
            : (typeof orderingSiteConfig.clover_merchant_id === "string" ? orderingSiteConfig.clover_merchant_id : ""),
      } : null,
    });
  } catch (error) {
    // PCI-DSS: Never log request body or card data in error logs
    Sentry.captureException(error);
    const safeError = createSafeErrorLog(error);
    console.error("Error fetching order:", safeError.message);
    return NextResponse.json(
      { error: "Failed to fetch order details" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/pay/[token]
 * Submit payment for an order.
 *
 * This is a public endpoint - the payment token itself is the authentication.
 * We use the admin client to avoid cookie dependencies that can fail on mobile
 * browsers (especially Safari with ITP restrictions).
 */
async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const body = await request.json();
    const { sourceId, source_id, clover_source, driver_tip_cents, phone, buyer_email_address, buyerEmailAddress, billingAddress, billing_address } = body;
    const requestId = makeRequestId();

    // Validate driver_tip_cents if provided (must be a non-negative integer or null)
    const tipCents = typeof driver_tip_cents === "number" && driver_tip_cents >= 0
      ? Math.round(driver_tip_cents)
      : null;

    const supabase = createAdminClient();

    // Find and validate order - include fields needed for ETA calculation
    const { data: order, error } = await supabase
      .from("orders")
      .select(`
        id,
        payment_token_expires_at,
        status,
        conversation_id,
        restaurant_id,
        total_cents,
        pos_confirmation,
        cart_summary,
        restaurants (
          timezone,
          ordering_site_type,
          ordering_site_config
        )
      `)
      .eq("payment_token", token)
      .eq("status", "payment_pending")
      .single();

    if (error || !order) {
      return NextResponse.json(
        { error: "Order not found or payment link expired" },
        { status: 404 }
      );
    }

    // Check if token is expired
    if (new Date(order.payment_token_expires_at) < new Date()) {
      return NextResponse.json(
        { error: "Payment link has expired" },
        { status: 404 }
      );
    }

    const restaurantData = order.restaurants;
    const restaurant = Array.isArray(restaurantData)
      ? restaurantData[0] as { timezone?: string | null; ordering_site_type?: string | null; ordering_site_config?: unknown } | undefined
      : restaurantData as { timezone?: string | null; ordering_site_type?: string | null; ordering_site_config?: unknown } | null;

    const orderingSiteType =
      typeof restaurant?.ordering_site_type === "string"
        ? restaurant.ordering_site_type
        : null;

    // Square: process payment via backend using card nonce / sourceId.
    if (orderingSiteType === "square") {
      const effectiveSourceId = sourceId || source_id;
      if (!effectiveSourceId) {
        return NextResponse.json(
          { error: "Missing payment sourceId" },
          { status: 400 }
        );
      }

      // Mark checkout in progress without introducing a timeout-based cleanup path.
      if (order.conversation_id) {
        const updated = await setConversationPlacingOrder(supabase, order.conversation_id);
        if (!updated) {
          console.error("Error updating conversation state to PLACING_ORDER");
        }
      }

      const backendUrl = `${getBackendApiBaseUrl()}/api/square/process-payment`;
      const normalizedBillingAddress = normalizeSquareBillingAddress(billingAddress || billing_address);
      try {
        const backendResp = await fetch(backendUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentToken: token,
            sourceId: effectiveSourceId,
            driverTipCents: tipCents,
            buyerEmailAddress: buyer_email_address || buyerEmailAddress || null,
            buyerPhoneNumber: phone ? String(phone) : null,
            billingAddress: normalizedBillingAddress,
          }),
        });

        const backendData = await backendResp.json().catch(() => null);
        if (!backendResp.ok) {
          if (order.conversation_id) {
            const restored = await restoreConversationWaitingPaymentIfPending(
              supabase,
              order.conversation_id,
              order.id
            );
            if (!restored) {
              console.error("Failed to restore conversation WAITING_PAYMENT state after Square payment failure");
            }
          }

          return NextResponse.json(
            { error: backendData?.error || "Payment failed. Please try again." },
            { status: backendResp.status }
          );
        }

        return NextResponse.json({
          success: true,
          orderId: order.id,
          status: backendData?.status || "placing",
        });
      } catch (squareError) {
        Sentry.captureException(squareError, {
          extra: { requestId, route: "/api/pay/[token]", stage: "square_forward" },
        });

        if (order.conversation_id) {
          const restored = await restoreConversationWaitingPaymentIfPending(
            supabase,
            order.conversation_id,
            order.id
          );
          if (!restored) {
            console.error("Failed to restore conversation WAITING_PAYMENT state after Square payment error");
          }
        }

        return NextResponse.json(
          { error: "Payment failed. Please try again." },
          { status: 502 }
        );
      }
    }

    // Clover: process payment via backend using hosted iframe token.
    if (orderingSiteType === "clover") {
      const source = typeof clover_source === "string" ? clover_source : null;
      if (!source) {
        return NextResponse.json(
          { error: "Missing Clover payment token" },
          { status: 400 }
        );
      }

      console.info("[PayAPI] clover_payment_start", {
        requestId,
        orderId: order.id,
        restaurantId: order.restaurant_id,
        totalCents: order.total_cents,
      });

      if (order.conversation_id) {
        const updated = await setConversationPlacingOrder(supabase, order.conversation_id);
        if (!updated) {
          console.error("Error updating conversation state to PLACING_ORDER");
        }
      }

      const backendUrl = `${getBackendApiBaseUrl()}/api/clover/process-payment`;
      const forwardedFor = request.headers.get("x-forwarded-for") || "";
      const clientIp = forwardedFor.split(",")[0]?.trim() || null;
      const normalizedBillingAddress = normalizeCloverBillingAddress(billingAddress || billing_address);

      const startedAt = Date.now();
      let backendResp: Response;
      let backendData: any;
      try {
        const out = await fetchJsonWithTimeout(
          backendUrl,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                requestId,
                paymentToken: token,
                source,
                driverTipCents: tipCents,
                buyerEmailAddress: buyer_email_address || buyerEmailAddress || null,
                buyerPhoneNumber: phone ? String(phone) : null,
                billingAddress: normalizedBillingAddress,
                clientIp,
              }),
            },
          { timeoutMs: 45_000, requestId }
        );
        backendResp = out.resp;
        backendData = out.data;
      } catch (err: any) {
        const durationMs = Date.now() - startedAt;
        console.error("[PayAPI] clover_forward_failed", {
          requestId,
          orderId: order.id,
          durationMs,
          message: err?.message || "unknown",
          isTimeout: Boolean((err as any)?.isTimeout),
        });
        Sentry.captureException(err, {
          extra: { requestId, route: "/api/pay/[token]", stage: "clover_forward" },
        });
        if (order.conversation_id) {
          const restored = await restoreConversationWaitingPaymentIfPending(
            supabase,
            order.conversation_id,
            order.id
          );
          if (!restored) {
            console.error("Failed to restore conversation WAITING_PAYMENT state after Clover payment error");
          }
        }
        return NextResponse.json(
          { error: "Payment is taking longer than expected. Please try again.", requestId },
          { status: (err as any)?.isTimeout ? 504 : 502 }
        );
      }

      const durationMs = Date.now() - startedAt;
      console.info("[PayAPI] clover_forward_result", {
        requestId,
        orderId: order.id,
        durationMs,
        status: backendResp.status,
        ok: backendResp.ok,
      });

      if (!backendResp.ok) {
        // Prefer details when the top-level error is a generic wrapper.
        const top = typeof backendData?.error === "string" ? backendData.error : null;
        const details = typeof backendData?.details === "string" ? backendData.details : null;
        const topLower = top ? top.toLowerCase() : "";
        const msg =
          details && (
            backendResp.status === 401 ||
            backendResp.status === 403 ||
            topLower.includes("failed to process clover payment") ||
            topLower === "payment failed" ||
            topLower.includes("authorization failed")
          )
            ? details
            : (top || details || "Payment failed. Please try again.");

        if (order.conversation_id) {
          const restored = await restoreConversationWaitingPaymentIfPending(
            supabase,
            order.conversation_id,
            order.id
          );
          if (!restored) {
            console.error("Failed to restore conversation WAITING_PAYMENT state after Clover payment failure");
          }
        }

        return NextResponse.json(
          { error: msg, requestId },
          { status: backendResp.status }
        );
      }

      return NextResponse.json({
        success: true,
        orderId: order.id,
        status: backendData?.status || "placing",
      });
    }

    return NextResponse.json(
      { error: "Unsupported POS for payments. Connect Square or Clover.", requestId },
      { status: 400 }
    );
  } catch (error) {
    // PCI-DSS: Never log the full error which may contain card data from request body
    Sentry.captureException(error);
    const safeError = createSafeErrorLog(error);
    console.error("Error processing payment:", safeError.message);
    return NextResponse.json(
      { error: "Failed to process payment" },
      { status: 500 }
    );
  }
}

// Export handlers with rate limiting applied (public endpoints - 20 req/min)
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handleGET(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handlePOST(request, context);
}

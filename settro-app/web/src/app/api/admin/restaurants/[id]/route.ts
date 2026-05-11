import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-auth";
import { validateOrderingUrl } from "@/lib/utils";
import { logAdminAction } from "@/lib/admin-audit";
import * as Sentry from "@sentry/nextjs";

const DAY_KEYS = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const TIME_24H_RE = /^[0-2][0-9]:[0-5][0-9]$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateOpenHours(value: unknown): { ok: true; value: Record<string, { open: string; close: string }> } | { ok: false; error: string } {
  if (!isPlainObject(value)) {
    return { ok: false, error: "open_hours must be an object" };
  }

  const out: Record<string, { open: string; close: string }> = {};
  for (const [day, hours] of Object.entries(value)) {
    if (!DAY_KEYS.has(day)) {
      return { ok: false, error: `Invalid day key in open_hours: ${day}` };
    }
    if (!isPlainObject(hours)) {
      return { ok: false, error: `Invalid hours for ${day}` };
    }
    const open = String(hours.open ?? "").trim();
    const close = String(hours.close ?? "").trim();
    if (!TIME_24H_RE.test(open) || !TIME_24H_RE.test(close)) {
      return { ok: false, error: `Invalid time range for ${day}` };
    }
    out[day] = { open, close };
  }

  return { ok: true, value: out };
}

// Verify admin session
async function verifyAdmin() {
  const session = await getAdminSession();
  return session !== null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    // Allowed fields that can be updated
    const allowedFields = [
      "legal_business_name",
      "dba_name",
      "ein",
      "business_type",
      "company_type",
      "stock_exchange",
      "stock_ticker",
      "rep_first_name",
      "rep_last_name",
      "rep_email",
      "rep_phone",
      "rep_job_title",
      "rep_job_position",
      "street_address",
      "street_address_2",
      "city",
      "state",
      "zip_code",
      "primary_forward_number",
      "ordering_url",
      "timezone",
      "website_contact_phone",
      "custom_domain",
      "facebook_url",
      "instagram_url",
      "existing_website_url",
      "scraped_brand_data",
      "twilio_customer_profile_sid",
      "twilio_brand_sid",
      "twilio_campaign_sid",
      "twilio_messaging_service_sid",
      "twilio_subaccount_sid",
      "twilio_phone_number_sid",
      "twilio_number_status",
      "agency_setup_status",
      "agency_last_error",
      "a2p_marketing_enabled",
      "a2p_brand_type",
      "a2p_compliance_snapshot",
      "a2p_compliance_version",
      "a2p_status",
      "fulfillment_modes",
      "open_hours",
      "ordering_site_type",
      "ordering_site_config",
    ];

    // Filter to only allowed fields
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(body)) {
      if (allowedFields.includes(key)) {
        updates[key] = value;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      );
    }

    // Validate ordering_url if being updated
    if (updates.ordering_url && typeof updates.ordering_url === "string") {
      const urlValidation = validateOrderingUrl(updates.ordering_url);
      if (!urlValidation.isValid) {
        return NextResponse.json(
          { error: urlValidation.error || "Invalid ordering URL" },
          { status: 400 }
        );
      }
    }

    // Validate open_hours if being updated
    if (updates.open_hours !== undefined) {
      const parsed = validateOpenHours(updates.open_hours);
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      updates.open_hours = parsed.value;
    }

    const supabase = createAdminClient();

    const { data, error } = await supabase
      .from("restaurants")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Restaurant update error:", error);
      return NextResponse.json(
        { error: "Failed to update restaurant" },
        { status: 500 }
      );
    }

    // Log restaurant update
    const session = await getAdminSession();
    if (session) {
      await logAdminAction(
        {
          admin_username: session.username,
          action_type: "restaurant_update",
          resource_type: "restaurant",
          resource_id: id,
          details: {
            fields_updated: Object.keys(updates),
          },
        },
        request
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Restaurant update error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

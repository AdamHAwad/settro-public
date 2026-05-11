import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-auth";
import * as Sentry from "@sentry/nextjs";

async function verifyAdmin() {
  const session = await getAdminSession();
  return session !== null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const supabase = createAdminClient();

    const [
      { data: restaurant, error: restaurantError },
      { data: latestRun, error: latestRunError },
      { data: outbox, error: outboxError },
      { data: campaigns, error: campaignsError },
    ] = await Promise.all([
      supabase
        .from("restaurants")
        .select(`
          id,
          name,
          a2p_status,
          twilio_number_status,
          agency_setup_status,
          agency_last_error,
          agency_last_error_at,
          a2p_marketing_enabled,
          a2p_brand_type,
          a2p_compliance_snapshot,
          a2p_compliance_version,
          twilio_brand_sid,
          twilio_campaign_sid,
          twilio_messaging_service_sid,
          twilio_subaccount_sid,
          twilio_number,
          proposed_domain,
          proposed_domain_tld,
          proposed_domain_price_usd,
          domain_purchase_status,
          domain_order_id,
          domain_order_status,
          domain_selected_at,
          domain_purchased_at,
          vercel_project_id,
          vercel_project_name,
          vercel_deployment_id,
          vercel_deployment_url,
          vercel_domain_verified,
          domain_last_error,
          domain_last_error_at,
          custom_domain,
          updated_at
        `)
        .eq("id", id)
        .single(),
      supabase
        .from("agency_workflow_runs")
        .select("id, workflow_key, status, current_step, error_message:last_error, started_at:created_at, completed_at, updated_at, created_at")
        .eq("restaurant_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("agency_outbox")
        .select("id, event_type, status, attempt_count, not_before, last_error, created_at, updated_at, processed_at")
        .eq("restaurant_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("restaurant_a2p_campaigns")
        .select("id, intent, twilio_usa2p_sid, twilio_campaign_sid, twilio_campaign_status, payload_snapshot, last_error, submitted_at, approved_at, rejected_at, updated_at")
        .eq("restaurant_id", id)
        .order("intent", { ascending: true }),
    ]);

    if (restaurantError || !restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const { data: events, error: eventsError } = await supabase
      .from("agency_workflow_events")
      .select("id, created_at, level, event, message, correlation_id, workflow_run_id, outbox_id, meta")
      .eq("restaurant_id", id)
      .order("created_at", { ascending: false })
      .limit(400);

    const eventsTableAvailable = !eventsError;
    const renderEvents = (events || []).filter((entry) =>
      String(entry.event || "").startsWith("template_render_")
    );
    const latestRenderEvent =
      renderEvents.length > 0
        ? renderEvents[0]
        : restaurant.agency_last_error
          ? {
              id: 0,
              created_at: restaurant.agency_last_error_at || new Date().toISOString(),
              level: "error",
              event: "template_render_failed",
              message: restaurant.agency_last_error,
              correlation_id: null,
              workflow_run_id: null,
              outbox_id: null,
              meta: { source: "restaurants.agency_last_error" },
            }
          : null;
    const response = {
      server_time: new Date().toISOString(),
      events_table_available: eventsTableAvailable,
      restaurant,
      latest_run: latestRunError ? null : latestRun || null,
      outbox: outboxError ? [] : outbox || [],
      campaigns: campaignsError ? [] : campaigns || [],
      events: eventsTableAvailable ? events || [] : [],
      render_diagnostics: eventsTableAvailable
        ? {
            latest_event: latestRenderEvent || null,
            recent_events: renderEvents.slice(0, 15),
          }
        : null,
      events_error: eventsTableAvailable ? null : eventsError?.message || "events table unavailable",
      latest_run_error: latestRunError ? latestRunError.message : null,
      outbox_error: outboxError ? outboxError.message : null,
      campaigns_error: campaignsError ? campaignsError.message : null,
    };

    return NextResponse.json(response);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to load agency monitor data" },
      { status: 500 }
    );
  }
}

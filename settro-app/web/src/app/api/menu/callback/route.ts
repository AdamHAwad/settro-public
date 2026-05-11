import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectMenuChanges, saveMenuChanges, getAlertPreferences } from "@/lib/menu-change-detector";
import { sendMenuChangeAlert } from "@/lib/menu-change-alerts";
import { revokeSquareAuthorization } from "@/lib/pos-switch-server";
import * as Sentry from "@sentry/nextjs";

const DAY_KEYS = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const TIME_24H_RE = /^[0-2][0-9]:[0-5][0-9]$/;
// Restaurants are created with these defaults (and historically onboarding would
// often leave them unchanged). We only auto-fill hours post-onboarding when the
// restaurant still has the defaults, to avoid overwriting manual settings.
const DEFAULT_OPEN_HOURS: Record<string, { open: string; close: string }> = {
  mon: { open: "11:00", close: "20:00" },
  tue: { open: "11:00", close: "20:00" },
  wed: { open: "11:00", close: "20:00" },
  thu: { open: "11:00", close: "20:00" },
  fri: { open: "11:00", close: "20:00" },
  sat: { open: "11:00", close: "20:00" },
  sun: { open: "11:00", close: "19:00" },
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDefaultOpenHours(value: unknown): boolean {
  if (!isPlainObject(value)) return false;

  for (const [day, expected] of Object.entries(DEFAULT_OPEN_HOURS)) {
    const hours = value[day];
    if (!isPlainObject(hours)) return false;
    const open = String(hours.open ?? "").trim();
    const close = String(hours.close ?? "").trim();
    if (open !== expected.open || close !== expected.close) return false;
  }

  return true;
}

function isDefaultFulfillmentModes(value: unknown): boolean {
  if (!Array.isArray(value)) return true;
  const normalized = value
    .map((v) => String(v).trim())
    .filter(Boolean);

  // Default is pickup-only.
  return normalized.length === 0 || (normalized.length === 1 && normalized[0] === "pickup");
}

function sanitizeFulfillmentModes(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const normalized = value
    .map((v) => String(v).trim())
    .filter((v) => v === "pickup" || v === "delivery");

  const deduped = Array.from(new Set(normalized));
  if (deduped.length === 0) return null;

  // Defensive: ensure pickup is always present (Settro assumes pickup exists).
  if (!deduped.includes("pickup")) deduped.unshift("pickup");
  return deduped;
}

function sanitizeOpenHours(
  value: unknown
): Record<string, { open: string; close: string }> | null {
  if (!isPlainObject(value)) return null;

  const out: Record<string, { open: string; close: string }> = {};
  for (const [day, hours] of Object.entries(value)) {
    if (!DAY_KEYS.has(day)) continue;
    if (!isPlainObject(hours)) continue;

    const open = String(hours.open ?? "").trim();
    const close = String(hours.close ?? "").trim();
    if (!TIME_24H_RE.test(open) || !TIME_24H_RE.test(close)) continue;
    // Treat open==close as closed and omit from persisted open_hours.
    if (open === close) continue;

    out[day] = { open, close };
  }

  return Object.keys(out).length > 0 ? out : null;
}

function hasCompleteOpenHoursMeta(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const coverageComplete = value.coverage_complete === true;
  if (coverageComplete) return true;
  const daysCoveredRaw = value.days_covered;
  const daysCovered = typeof daysCoveredRaw === "number" ? daysCoveredRaw : Number(daysCoveredRaw);
  if (daysCovered === 7) return true;
  const daysSeenRaw = value.days_seen;
  const daysSeen = typeof daysSeenRaw === "number" ? daysSeenRaw : Number(daysSeenRaw);
  return daysSeen === 7;
}

async function markSwitchFailed(
  supabase: ReturnType<typeof createAdminClient>,
  switchId: string | null,
  message: string
) {
  if (!switchId) return;

  await supabase
    .from("restaurant_pos_switches")
    .update({
      status: "failed",
      error: message,
      completed_at: new Date().toISOString(),
    })
    .eq("id", switchId)
    .in("status", ["awaiting_auth", "syncing_target_menu"]);
}

export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const restaurantId = searchParams.get("restaurant_id");
    const posTypeFromQuery = searchParams.get("pos_type");
    const switchIdFromQuery = searchParams.get("switch_id");

    if (!restaurantId) {
      return NextResponse.json(
        { error: "restaurant_id required" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { status, menu_data, error, fulfillment_modes, open_hours, open_hours_meta } = body;
    const switchId = String(body?.switch_id || switchIdFromQuery || "").trim() || null;
    const posTypeRaw = String(body?.pos_type || posTypeFromQuery || "").toLowerCase().trim();
    if (posTypeRaw !== "square" && posTypeRaw !== "clover") {
      return NextResponse.json(
        { error: "pos_type must be square or clover" },
        { status: 400 }
      );
    }
    const posType = posTypeRaw;

    const supabase = createAdminClient();

    if (status === "completed" && menu_data) {
      const detectedFulfillmentModes = sanitizeFulfillmentModes(fulfillment_modes);
      const detectedOpenHours = hasCompleteOpenHoursMeta(open_hours_meta)
        ? sanitizeOpenHours(open_hours)
        : null;

      // First, fetch the current menu data for comparison
      const { data: currentCache } = await supabase
        .from("restaurant_menu_cache")
        .select("menu_data, previous_menu_data")
        .eq("restaurant_id", restaurantId)
        .eq("pos_type", posType)
        .single();

      const oldMenuData = currentCache?.menu_data;

      // Update cache with scraped menu data, preserving old data for comparison
      const { error: updateError } = await supabase
        .from("restaurant_menu_cache")
        .update({
          menu_data,
          previous_menu_data: oldMenuData || null,
          scrape_status: "completed",
          last_synced_at: new Date().toISOString(),
          item_count: menu_data.total_items || 0,
          category_count: menu_data.total_categories || 0,
          scrape_error: null,
        })
        .eq("restaurant_id", restaurantId)
        .eq("pos_type", posType);

      if (updateError) {
        console.error("Error updating menu cache:", updateError);
        return NextResponse.json(
          { error: "Failed to save menu data" },
          { status: 500 }
        );
      }

      console.log(
        `Menu scrape completed for ${restaurantId}: ${menu_data.total_items} items`
      );

      // During onboarding (and only if the restaurant still has defaults), allow the POS sync
      // pipeline to persist detected configuration like hours/fulfillment modes. This avoids
      // manual inputs and does not overwrite user edits.
      try {
        if (detectedFulfillmentModes || detectedOpenHours) {
          const { data: currentRestaurant, error: restaurantFetchError } = await supabase
            .from("restaurants")
            .select("onboarding_completed, open_hours, fulfillment_modes, ordering_site_type, ordering_site_config")
            .eq("id", restaurantId)
            .single();

          if (restaurantFetchError || !currentRestaurant) {
            console.error("Error fetching restaurant for config update:", restaurantFetchError);
            // Don't fail callback; skip config persistence.
          } else {
            const isActiveProvider =
              String(currentRestaurant.ordering_site_type || "").toLowerCase().trim() === posType;
            const restaurantUpdates: Record<string, unknown> = {};
            const allowFulfillmentUpdate =
              isActiveProvider &&
              (currentRestaurant.onboarding_completed === false ||
                isDefaultFulfillmentModes(currentRestaurant.fulfillment_modes));

            const orderingSiteConfig =
              isPlainObject(currentRestaurant.ordering_site_config)
                ? currentRestaurant.ordering_site_config
                : {};
            const openHoursSource = String(orderingSiteConfig.open_hours_source ?? "").trim().toLowerCase();
            const isManualHours = openHoursSource === "manual";

            // Clover hours should stay in sync with Clover unless the user explicitly overrides hours
            // in Settro Settings (which sets `ordering_site_config.open_hours_source = 'manual'`).
            const allowProviderHoursUpdate =
              posType === "clover" &&
              String(currentRestaurant.ordering_site_type || "").toLowerCase().trim() === "clover" &&
              !isManualHours;

            const allowOpenHoursUpdate =
              isActiveProvider &&
              (
                currentRestaurant.onboarding_completed === false ||
                !currentRestaurant.open_hours ||
                isDefaultOpenHours(currentRestaurant.open_hours) ||
                allowProviderHoursUpdate
              );

            if (allowFulfillmentUpdate && detectedFulfillmentModes) {
              restaurantUpdates.fulfillment_modes = detectedFulfillmentModes;
            }
            if (allowOpenHoursUpdate && detectedOpenHours) {
              restaurantUpdates.open_hours = detectedOpenHours;
              restaurantUpdates.ordering_site_config = {
                ...orderingSiteConfig,
                open_hours_source: posType,
                open_hours_synced_at: new Date().toISOString(),
              };
            }

            if (Object.keys(restaurantUpdates).length > 0) {
              const { error: restaurantUpdateError } = await supabase
                .from("restaurants")
                .update(restaurantUpdates)
                .eq("id", restaurantId);

              if (restaurantUpdateError) {
                console.error("Error updating restaurant config from scrape:", restaurantUpdateError);
              } else {
                console.log("Updated restaurant config from scrape:", {
                  restaurantId,
                  posType,
                  isActiveProvider,
                  fulfillment_modes: detectedFulfillmentModes ?? undefined,
                  open_hours: detectedOpenHours ? Object.keys(detectedOpenHours).length : undefined,
                  allowFulfillmentUpdate,
                  allowOpenHoursUpdate,
                });
              }
            }
          }
        }
      } catch (configError) {
        // Never fail menu callback on config detection persistence.
        Sentry.captureException(configError);
        console.error("Error persisting detected config:", configError);
      }

      if (switchId) {
        try {
          const { data: currentRestaurant } = await supabase
            .from("restaurants")
            .select("ordering_site_type, ordering_site_config")
            .eq("id", restaurantId)
            .maybeSingle();

          const oldProvider =
            typeof currentRestaurant?.ordering_site_type === "string"
              ? currentRestaurant.ordering_site_type
              : null;
          const oldConfig =
            isPlainObject(currentRestaurant?.ordering_site_config)
              ? currentRestaurant.ordering_site_config
              : {};

          const { data: finalizeData, error: finalizeError } = await supabase.rpc(
            "finalize_restaurant_pos_switch",
            {
              p_switch_id: switchId,
              p_fulfillment_modes: detectedFulfillmentModes,
              p_open_hours: detectedOpenHours,
            }
          );

          if (finalizeError) {
            console.error("POS switch finalize failed:", finalizeError);
            await markSwitchFailed(
              supabase,
              switchId,
              finalizeError.message || "Failed to finalize POS switch"
            );
          } else if (finalizeData?.ok === true && oldProvider === "square") {
            revokeSquareAuthorization(
              typeof oldConfig.square_access_token === "string"
                ? oldConfig.square_access_token
                : null
            ).catch((revokeError) => {
              Sentry.captureException(revokeError);
              console.error("Square revoke after POS switch failed:", revokeError);
            });
          } else if (finalizeData?.ok !== true && finalizeData?.status !== "cancelled") {
            await markSwitchFailed(
              supabase,
              switchId,
              String(finalizeData?.error || "Failed to finalize POS switch")
            );
          }
        } catch (switchFinalizeError) {
          Sentry.captureException(switchFinalizeError);
          console.error("Error finalizing POS switch from menu callback:", switchFinalizeError);
          await markSwitchFailed(
            supabase,
            switchId,
            switchFinalizeError instanceof Error
              ? switchFinalizeError.message
              : "Failed to finalize POS switch"
          );
        }
      }

      // Detect and alert on menu changes if we have previous data
      if (oldMenuData) {
        try {
          // Get alert preferences for threshold
          const prefs = await getAlertPreferences(supabase, restaurantId);
          const threshold = prefs?.price_change_threshold_percent || 10;

          // Detect changes
          const changes = detectMenuChanges(oldMenuData, menu_data, threshold);

          if (changes.hasSignificantChanges) {
            // Get restaurant name
            const { data: restaurant } = await supabase
              .from("restaurants")
              .select("name, twilio_number")
              .eq("id", restaurantId)
              .single();

            const restaurantName = restaurant?.name || "Your Restaurant";

            // Save changes to database
            const savedAlerts = await saveMenuChanges(supabase, restaurantId, changes);
            const alertIds = savedAlerts.map((a: { id: string }) => a.id);

            // Send notifications
            await sendMenuChangeAlert(
              supabase,
              restaurantId,
              restaurantName,
              changes,
              alertIds,
              restaurant?.twilio_number
            );

            console.log(
              `Menu change alerts processed for ${restaurantId}: ` +
              `${changes.newItems.length} new, ${changes.removedItems.length} removed, ` +
              `${changes.priceIncreases.length} price increases, ${changes.priceDecreases.length} price decreases`
            );
          }
        } catch (alertError) {
          // Log but don't fail the callback if alerts fail
          Sentry.captureException(alertError);
          console.error("Error processing menu change alerts:", alertError);
        }
      }
    } else if (status === "failed") {
      // Update cache with error status
      const { error: updateError } = await supabase
        .from("restaurant_menu_cache")
        .update({
          scrape_status: "failed",
          scrape_error: error || "Unknown error",
        })
        .eq("restaurant_id", restaurantId)
        .eq("pos_type", posType);

      if (updateError) {
        console.error("Error updating menu cache with failure:", updateError);
      }

      console.error(`Menu scrape failed for ${restaurantId}: ${error}`);
      await markSwitchFailed(
        supabase,
        switchId,
        String(error || `${posType} menu sync failed`)
      );
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Menu callback error:", error);
    return NextResponse.json(
      { error: "Callback processing failed" },
      { status: 500 }
    );
  }
}

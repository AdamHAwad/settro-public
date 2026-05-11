import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

// GET - Fetch menu items with their availability status
export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user's restaurant
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!userRestaurant) {
      return NextResponse.json(
        { error: "No restaurant found" },
        { status: 404 }
      );
    }

    const restaurantId = userRestaurant.restaurant_id;

    const { data: restaurantRow } = await supabase
      .from("restaurants")
      .select("ordering_site_type")
      .eq("id", restaurantId)
      .single();

    const orderingSiteType =
      typeof restaurantRow?.ordering_site_type === "string"
        ? restaurantRow.ordering_site_type
        : null;
    const posLabel =
      orderingSiteType === "square"
        ? "Square"
        : orderingSiteType === "clover"
          ? "Clover"
          : "Unsupported POS";

    if (orderingSiteType !== "square" && orderingSiteType !== "clover") {
      return NextResponse.json({
        items: [],
        last_synced_at: null,
        restaurant_id: restaurantId,
        ordering_site_type: orderingSiteType,
        pos_label: posLabel,
        unsupported: true,
      });
    }

    // Get the cached menu data
    const { data: menuCache } = await supabase
      .from("restaurant_menu_cache")
      .select("menu_data, last_synced_at")
      .eq("restaurant_id", restaurantId)
      .eq("pos_type", orderingSiteType)
      .single();

    // Extract menu items from the cached menu data
    interface MenuItem {
      name: string;
      category: string;
      price_cents: number | null;
      description: string;

      // Availability derived from the POS menu cache only (no Settro-side overrides).
      auto_out_of_stock: boolean;
      effective_is_available: boolean;
      effective_unavailable_reason: string | null;
    }

    const menuItems: MenuItem[] = [];

    if (menuCache?.menu_data?.categories) {
      for (const category of menuCache.menu_data.categories) {
        if (category.items) {
          for (const item of category.items) {
            const auto_out_of_stock = Boolean(item.out_of_stock);

            const effective_is_available = !auto_out_of_stock;

            const effective_unavailable_reason = auto_out_of_stock
              ? `Out of stock on ${posLabel}`
              : null;

            menuItems.push({
              name: item.name,
              category: category.name || "Uncategorized",
              price_cents: item.price_cents || null,
              description: item.description || "",

              auto_out_of_stock,
              effective_is_available,
              effective_unavailable_reason,
            });
          }
        }
      }
    }

    return NextResponse.json({
      items: menuItems,
      last_synced_at: menuCache?.last_synced_at,
      restaurant_id: restaurantId,
      ordering_site_type: orderingSiteType,
      pos_label: posLabel,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error fetching menu availability:", error);
    return NextResponse.json(
      { error: "Failed to fetch menu availability" },
      { status: 500 }
    );
  }
}

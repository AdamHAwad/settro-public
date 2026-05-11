/**
 * Menu Change Detector
 *
 * Detects significant menu changes by comparing old and new menu data:
 * - New items added
 * - Items removed
 * - Price changes (configurable threshold, default >10%)
 */

import { SupabaseClient } from "@supabase/supabase-js";

interface MenuItem {
  name: string;
  price_cents: number | null;
  priceCents?: number | null;
  category: string;
}

interface MenuCategory {
  name?: string;
  items?: MenuItem[];
}

interface MenuData {
  categories?: MenuCategory[];
  total_items?: number;
  total_categories?: number;
}

interface ChangeEntry {
  name: string;
  category: string;
  price_cents: number | null;
}

interface PriceChangeEntry {
  name: string;
  category: string;
  old_price_cents: number;
  new_price_cents: number;
  change_percent: number;
}

export interface MenuChanges {
  newItems: ChangeEntry[];
  removedItems: ChangeEntry[];
  priceIncreases: PriceChangeEntry[];
  priceDecreases: PriceChangeEntry[];
  hasSignificantChanges: boolean;
}

export interface AlertPreferences {
  alert_on_new_items: boolean;
  alert_on_removed_items: boolean;
  alert_on_price_change: boolean;
  price_change_threshold_percent: number;
  notify_via_email: boolean;
  notify_via_sms: boolean;
  alert_email: string | null;
  alert_phone: string | null;
}

/**
 * Extract items from menu data structure
 */
function extractMenuItems(
  menuData: MenuData
): Map<string, { name: string; price_cents: number | null; category: string }> {
  const items = new Map<
    string,
    { name: string; price_cents: number | null; category: string }
  >();

  if (!menuData || !menuData.categories) {
    return items;
  }

  for (const category of menuData.categories) {
    const categoryName = category.name || "Uncategorized";
    if (!category.items) continue;

    for (const item of category.items) {
      const itemKey = item.name?.toLowerCase().trim();
      if (!itemKey) continue;

      items.set(itemKey, {
        name: item.name,
        price_cents: item.price_cents || item.priceCents || null,
        category: categoryName,
      });
    }
  }

  return items;
}

/**
 * Detect changes between old and new menu data
 */
export function detectMenuChanges(
  oldMenuData: MenuData | null,
  newMenuData: MenuData | null,
  priceChangeThreshold: number = 10
): MenuChanges {
  const changes: MenuChanges = {
    newItems: [],
    removedItems: [],
    priceIncreases: [],
    priceDecreases: [],
    hasSignificantChanges: false,
  };

  if (!oldMenuData || !newMenuData) {
    return changes;
  }

  const oldItems = extractMenuItems(oldMenuData);
  const newItems = extractMenuItems(newMenuData);

  // Find new items (in new but not in old)
  for (const [key, item] of newItems) {
    if (!oldItems.has(key)) {
      changes.newItems.push({
        name: item.name,
        category: item.category,
        price_cents: item.price_cents,
      });
    }
  }

  // Find removed items (in old but not in new)
  for (const [key, item] of oldItems) {
    if (!newItems.has(key)) {
      changes.removedItems.push({
        name: item.name,
        category: item.category,
        price_cents: item.price_cents,
      });
    }
  }

  // Find price changes (items in both)
  for (const [key, newItem] of newItems) {
    const oldItem = oldItems.get(key);
    if (!oldItem) continue;

    // Skip if either price is null/undefined
    if (oldItem.price_cents == null || newItem.price_cents == null) continue;

    const priceDiff = newItem.price_cents - oldItem.price_cents;
    const percentChange =
      oldItem.price_cents > 0
        ? (priceDiff / oldItem.price_cents) * 100
        : 0;

    if (Math.abs(percentChange) >= priceChangeThreshold) {
      const changeEntry: PriceChangeEntry = {
        name: newItem.name,
        category: newItem.category,
        old_price_cents: oldItem.price_cents,
        new_price_cents: newItem.price_cents,
        change_percent: Math.round(percentChange * 10) / 10,
      };

      if (priceDiff > 0) {
        changes.priceIncreases.push(changeEntry);
      } else {
        changes.priceDecreases.push(changeEntry);
      }
    }
  }

  // Determine if there are significant changes worth alerting
  changes.hasSignificantChanges =
    changes.newItems.length > 0 ||
    changes.removedItems.length > 0 ||
    changes.priceIncreases.length > 0 ||
    changes.priceDecreases.length > 0;

  return changes;
}

/**
 * Save detected changes to the database
 */
export async function saveMenuChanges(
  supabase: SupabaseClient,
  restaurantId: string,
  changes: MenuChanges
): Promise<Array<{ id: string; type: string; item: string }>> {
  const savedAlerts: Array<{ id: string; type: string; item: string }> = [];
  const now = new Date().toISOString();

  // Save new items
  for (const item of changes.newItems) {
    const { data, error } = await supabase
      .from("menu_change_alerts")
      .insert({
        restaurant_id: restaurantId,
        change_type: "new_items",
        item_name: item.name,
        category: item.category,
        new_value: item.price_cents?.toString(),
        detected_at: now,
      })
      .select("id")
      .single();

    if (!error && data) {
      savedAlerts.push({ id: data.id, type: "new_items", item: item.name });
    }
  }

  // Save removed items
  for (const item of changes.removedItems) {
    const { data, error } = await supabase
      .from("menu_change_alerts")
      .insert({
        restaurant_id: restaurantId,
        change_type: "removed_items",
        item_name: item.name,
        category: item.category,
        old_value: item.price_cents?.toString(),
        detected_at: now,
      })
      .select("id")
      .single();

    if (!error && data) {
      savedAlerts.push({ id: data.id, type: "removed_items", item: item.name });
    }
  }

  // Save price increases
  for (const item of changes.priceIncreases) {
    const { data, error } = await supabase
      .from("menu_change_alerts")
      .insert({
        restaurant_id: restaurantId,
        change_type: "price_increase",
        item_name: item.name,
        category: item.category,
        old_value: item.old_price_cents.toString(),
        new_value: item.new_price_cents.toString(),
        price_change_percent: item.change_percent,
        detected_at: now,
      })
      .select("id")
      .single();

    if (!error && data) {
      savedAlerts.push({ id: data.id, type: "price_increase", item: item.name });
    }
  }

  // Save price decreases
  for (const item of changes.priceDecreases) {
    const { data, error } = await supabase
      .from("menu_change_alerts")
      .insert({
        restaurant_id: restaurantId,
        change_type: "price_decrease",
        item_name: item.name,
        category: item.category,
        old_value: item.old_price_cents.toString(),
        new_value: item.new_price_cents.toString(),
        price_change_percent: item.change_percent,
        detected_at: now,
      })
      .select("id")
      .single();

    if (!error && data) {
      savedAlerts.push({ id: data.id, type: "price_decrease", item: item.name });
    }
  }

  // Update the last_change_detected_at in menu cache
  if (savedAlerts.length > 0) {
    await supabase
      .from("restaurant_menu_cache")
      .update({ last_change_detected_at: now })
      .eq("restaurant_id", restaurantId);
  }

  return savedAlerts;
}

/**
 * Get alert preferences for a restaurant
 */
export async function getAlertPreferences(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<AlertPreferences> {
  const { data } = await supabase
    .from("menu_alert_preferences")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .single();

  if (!data) {
    // Return default preferences
    return {
      alert_on_new_items: true,
      alert_on_removed_items: true,
      alert_on_price_change: true,
      price_change_threshold_percent: 10,
      notify_via_email: true,
      notify_via_sms: false,
      alert_email: null,
      alert_phone: null,
    };
  }

  return data as AlertPreferences;
}

/**
 * Format currency from cents
 */
export function formatPrice(cents: number | null): string {
  if (cents == null) return "N/A";
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Generate a human-readable diff summary
 */
export function generateDiffSummary(changes: MenuChanges): string {
  const lines: string[] = [];

  if (changes.newItems.length > 0) {
    lines.push(`NEW ITEMS (${changes.newItems.length}):`);
    for (const item of changes.newItems) {
      const price = item.price_cents ? ` - ${formatPrice(item.price_cents)}` : "";
      lines.push(`  + ${item.name}${price} (${item.category})`);
    }
    lines.push("");
  }

  if (changes.removedItems.length > 0) {
    lines.push(`REMOVED ITEMS (${changes.removedItems.length}):`);
    for (const item of changes.removedItems) {
      const price = item.price_cents ? ` - ${formatPrice(item.price_cents)}` : "";
      lines.push(`  - ${item.name}${price} (${item.category})`);
    }
    lines.push("");
  }

  if (changes.priceIncreases.length > 0) {
    lines.push(`PRICE INCREASES (${changes.priceIncreases.length}):`);
    for (const item of changes.priceIncreases) {
      lines.push(
        `  ${item.name}: ${formatPrice(item.old_price_cents)} -> ${formatPrice(item.new_price_cents)} (+${item.change_percent}%)`
      );
    }
    lines.push("");
  }

  if (changes.priceDecreases.length > 0) {
    lines.push(`PRICE DECREASES (${changes.priceDecreases.length}):`);
    for (const item of changes.priceDecreases) {
      lines.push(
        `  ${item.name}: ${formatPrice(item.old_price_cents)} -> ${formatPrice(item.new_price_cents)} (${item.change_percent}%)`
      );
    }
    lines.push("");
  }

  if (lines.length === 0) {
    return "No significant menu changes detected.";
  }

  return lines.join("\n").trim();
}

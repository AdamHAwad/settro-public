/**
 * Menu Change Detector Service
 *
 * Detects significant menu changes by comparing old and new menu data:
 * - New items added
 * - Items removed
 * - Price changes (configurable threshold, default >10%)
 *
 * Returns a diff of changes for alerting restaurant owners.
 */

import { query } from '../db/pool.js';
import logger from '../lib/logger.js';

/**
 * Extract items from menu data structure
 * @param {Object} menuData - Menu data from scraping
 * @returns {Map<string, {name: string, price_cents: number, category: string}>}
 */
function extractMenuItems(menuData) {
  const items = new Map();

  if (!menuData || !menuData.categories) {
    return items;
  }

  for (const category of menuData.categories) {
    const categoryName = category.name || 'Uncategorized';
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
 * @param {Object} oldMenuData - Previous menu data
 * @param {Object} newMenuData - New menu data
 * @param {number} priceChangeThreshold - Percentage threshold for price alerts (default 10)
 * @returns {Object} Changes detected
 */
export function detectMenuChanges(oldMenuData, newMenuData, priceChangeThreshold = 10) {
  const changes = {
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
    const percentChange = oldItem.price_cents > 0
      ? (priceDiff / oldItem.price_cents) * 100
      : 0;

    if (Math.abs(percentChange) >= priceChangeThreshold) {
      const changeEntry = {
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
 * @param {string} restaurantId - Restaurant UUID
 * @param {Object} changes - Detected changes object
 * @returns {Promise<Array>} Saved alert records
 */
export async function saveMenuChanges(restaurantId, changes) {
  const savedAlerts = [];
  const now = new Date().toISOString();

  try {
    // Save new items
    for (const item of changes.newItems) {
      const result = await query(`
        INSERT INTO menu_change_alerts (restaurant_id, change_type, item_name, category, new_value, detected_at)
        VALUES ($1, 'new_items', $2, $3, $4, $5)
        RETURNING id
      `, [restaurantId, item.name, item.category, item.price_cents?.toString(), now]);
      savedAlerts.push({ id: result.rows[0].id, type: 'new_items', item: item.name });
    }

    // Save removed items
    for (const item of changes.removedItems) {
      const result = await query(`
        INSERT INTO menu_change_alerts (restaurant_id, change_type, item_name, category, old_value, detected_at)
        VALUES ($1, 'removed_items', $2, $3, $4, $5)
        RETURNING id
      `, [restaurantId, item.name, item.category, item.price_cents?.toString(), now]);
      savedAlerts.push({ id: result.rows[0].id, type: 'removed_items', item: item.name });
    }

    // Save price increases
    for (const item of changes.priceIncreases) {
      const result = await query(`
        INSERT INTO menu_change_alerts (restaurant_id, change_type, item_name, category, old_value, new_value, price_change_percent, detected_at)
        VALUES ($1, 'price_increase', $2, $3, $4, $5, $6, $7)
        RETURNING id
      `, [restaurantId, item.name, item.category, item.old_price_cents.toString(), item.new_price_cents.toString(), item.change_percent, now]);
      savedAlerts.push({ id: result.rows[0].id, type: 'price_increase', item: item.name });
    }

    // Save price decreases
    for (const item of changes.priceDecreases) {
      const result = await query(`
        INSERT INTO menu_change_alerts (restaurant_id, change_type, item_name, category, old_value, new_value, price_change_percent, detected_at)
        VALUES ($1, 'price_decrease', $2, $3, $4, $5, $6, $7)
        RETURNING id
      `, [restaurantId, item.name, item.category, item.old_price_cents.toString(), item.new_price_cents.toString(), item.change_percent, now]);
      savedAlerts.push({ id: result.rows[0].id, type: 'price_decrease', item: item.name });
    }

    // Update the last_change_detected_at in menu cache
    if (savedAlerts.length > 0) {
      await query(`
        UPDATE restaurant_menu_cache
        SET last_change_detected_at = $1
        WHERE restaurant_id = $2
      `, [now, restaurantId]);
    }

    logger.info('Saved menu change alerts', {
      restaurantId,
      alertCount: savedAlerts.length,
      newItems: changes.newItems.length,
      removedItems: changes.removedItems.length,
      priceIncreases: changes.priceIncreases.length,
      priceDecreases: changes.priceDecreases.length,
    });

    return savedAlerts;
  } catch (error) {
    logger.error('Error saving menu changes', { restaurantId, error: error.message });
    throw error;
  }
}

/**
 * Get alert preferences for a restaurant
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<Object|null>} Alert preferences or null
 */
export async function getAlertPreferences(restaurantId) {
  try {
    const result = await query(`
      SELECT *
      FROM menu_alert_preferences
      WHERE restaurant_id = $1
    `, [restaurantId]);

    if (result.rows.length === 0) {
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

    return result.rows[0];
  } catch (error) {
    logger.error('Error fetching alert preferences', { restaurantId, error: error.message });
    return null;
  }
}

/**
 * Get owner contact info for a restaurant
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<{email: string|null, phone: string|null, name: string|null}>}
 */
export async function getOwnerContactInfo(restaurantId) {
  try {
    // First check alert preferences for custom contact info
    const prefsResult = await query(`
      SELECT alert_email, alert_phone
      FROM menu_alert_preferences
      WHERE restaurant_id = $1
    `, [restaurantId]);

    if (prefsResult.rows.length > 0 && (prefsResult.rows[0].alert_email || prefsResult.rows[0].alert_phone)) {
      return {
        email: prefsResult.rows[0].alert_email,
        phone: prefsResult.rows[0].alert_phone,
        name: null,
      };
    }

    // Fall back to owner from user_restaurants
    const ownerResult = await query(`
      SELECT u.email, r.rep_phone as phone, r.rep_first_name as name
      FROM restaurants r
      JOIN user_restaurants ur ON ur.restaurant_id = r.id AND ur.role = 'owner'
      JOIN app_users u ON u.id = ur.user_id
      WHERE r.id = $1
      LIMIT 1
    `, [restaurantId]);

    if (ownerResult.rows.length > 0) {
      return {
        email: ownerResult.rows[0].email,
        phone: ownerResult.rows[0].phone,
        name: ownerResult.rows[0].name,
      };
    }

    return { email: null, phone: null, name: null };
  } catch (error) {
    logger.error('Error fetching owner contact info', { restaurantId, error: error.message });
    return { email: null, phone: null, name: null };
  }
}

/**
 * Mark alerts as sent
 * @param {Array<string>} alertIds - Array of alert UUIDs
 * @param {string} sentVia - How the alert was sent ('email', 'sms', or 'both')
 */
export async function markAlertsSent(alertIds, sentVia) {
  if (!alertIds || alertIds.length === 0) return;

  try {
    await query(`
      UPDATE menu_change_alerts
      SET alert_sent_at = NOW(), alert_sent_via = $1
      WHERE id = ANY($2)
    `, [sentVia, alertIds]);

    logger.info('Marked alerts as sent', { alertCount: alertIds.length, sentVia });
  } catch (error) {
    logger.error('Error marking alerts as sent', { alertIds, error: error.message });
    throw error;
  }
}

/**
 * Get pending alerts for a restaurant (not yet sent)
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<Array>} Pending alerts
 */
export async function getPendingAlerts(restaurantId) {
  try {
    const result = await query(`
      SELECT *
      FROM menu_change_alerts
      WHERE restaurant_id = $1 AND alert_sent_at IS NULL
      ORDER BY detected_at DESC
    `, [restaurantId]);

    return result.rows;
  } catch (error) {
    logger.error('Error fetching pending alerts', { restaurantId, error: error.message });
    return [];
  }
}

/**
 * Format currency from cents
 * @param {number} cents - Amount in cents
 * @returns {string} Formatted currency string
 */
export function formatPrice(cents) {
  if (cents == null) return 'N/A';
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Generate a human-readable diff summary
 * @param {Object} changes - Changes object from detectMenuChanges
 * @returns {string} Formatted diff summary
 */
export function generateDiffSummary(changes) {
  const lines = [];

  if (changes.newItems.length > 0) {
    lines.push(`NEW ITEMS (${changes.newItems.length}):`);
    for (const item of changes.newItems) {
      const price = item.price_cents ? ` - ${formatPrice(item.price_cents)}` : '';
      lines.push(`  + ${item.name}${price} (${item.category})`);
    }
    lines.push('');
  }

  if (changes.removedItems.length > 0) {
    lines.push(`REMOVED ITEMS (${changes.removedItems.length}):`);
    for (const item of changes.removedItems) {
      const price = item.price_cents ? ` - ${formatPrice(item.price_cents)}` : '';
      lines.push(`  - ${item.name}${price} (${item.category})`);
    }
    lines.push('');
  }

  if (changes.priceIncreases.length > 0) {
    lines.push(`PRICE INCREASES (${changes.priceIncreases.length}):`);
    for (const item of changes.priceIncreases) {
      lines.push(`  ${item.name}: ${formatPrice(item.old_price_cents)} → ${formatPrice(item.new_price_cents)} (+${item.change_percent}%)`);
    }
    lines.push('');
  }

  if (changes.priceDecreases.length > 0) {
    lines.push(`PRICE DECREASES (${changes.priceDecreases.length}):`);
    for (const item of changes.priceDecreases) {
      lines.push(`  ${item.name}: ${formatPrice(item.old_price_cents)} → ${formatPrice(item.new_price_cents)} (${item.change_percent}%)`);
    }
    lines.push('');
  }

  if (lines.length === 0) {
    return 'No significant menu changes detected.';
  }

  return lines.join('\n').trim();
}

export default {
  detectMenuChanges,
  saveMenuChanges,
  getAlertPreferences,
  getOwnerContactInfo,
  markAlertsSent,
  getPendingAlerts,
  formatPrice,
  generateDiffSummary,
};

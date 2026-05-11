/**
 * Modifier Conflict Detector
 *
 * Detects conflicting modifiers in an order (e.g., "no cheese" and "extra cheese").
 * Conflict rules are stored per-restaurant in the menu cache.
 */

import { query } from '../db/pool.js';

/**
 * Default conflict rules used when no restaurant-specific rules exist.
 * Each group contains modifiers that conflict with each other.
 */
const DEFAULT_CONFLICT_RULES = [
  { group: 'cheese', modifiers: ['no cheese', 'extra cheese', 'light cheese', 'double cheese'] },
  { group: 'onions', modifiers: ['no onions', 'extra onions', 'grilled onions', 'raw onions'] },
  { group: 'lettuce', modifiers: ['no lettuce', 'extra lettuce', 'light lettuce'] },
  { group: 'tomato', modifiers: ['no tomato', 'extra tomato', 'light tomato', 'no tomatoes', 'extra tomatoes'] },
  { group: 'pickles', modifiers: ['no pickles', 'extra pickles', 'light pickles'] },
  { group: 'mayo', modifiers: ['no mayo', 'extra mayo', 'light mayo', 'no mayonnaise', 'extra mayonnaise'] },
  { group: 'sauce', modifiers: ['no sauce', 'extra sauce', 'light sauce', 'sauce on the side'] },
  { group: 'spice', modifiers: ['mild', 'medium', 'hot', 'extra hot', 'no spice', 'extra spicy'] },
  { group: 'ice', modifiers: ['no ice', 'extra ice', 'light ice'] },
  { group: 'salt', modifiers: ['no salt', 'extra salt', 'light salt', 'unsalted'] },
];

/**
 * Normalize a modifier string for comparison.
 * Converts to lowercase and removes extra whitespace.
 */
function normalizeModifier(modifier) {
  return modifier.toLowerCase().trim().replace(/\s+/g, ' ');
}

function asModifierArray(modifiers) {
  if (!Array.isArray(modifiers)) return [];
  return modifiers
    .map((m) => String(m || '').trim())
    .filter(Boolean);
}

function buildMenuModifierIndex(menuData) {
  const byNameLower = new Map();
  const bySquareCatalogId = new Map();
  const byCloverItemId = new Map();

  const categories = Array.isArray(menuData?.categories) ? menuData.categories : [];
  for (const category of categories) {
    const items = Array.isArray(category?.items) ? category.items : [];
    for (const item of items) {
      const itemName = String(item?.name || '').trim();
      if (!itemName) continue;

      const groupsRaw = Array.isArray(item?.modifiers) ? item.modifiers : [];
      const groups = [];
      const optionToGroup = new Map();

      for (const g of groupsRaw) {
        const optionsRaw = Array.isArray(g?.options) ? g.options : [];
        const options = optionsRaw
          .map((o) => String(o?.name || '').trim())
          .filter(Boolean);
        if (options.length === 0) continue;

        const maxSelRaw = Number(g?.max_selections ?? 0);
        const normalizedMax = Number.isFinite(maxSelRaw) && maxSelRaw > 0 ? Math.floor(maxSelRaw) : options.length;
        const minSelRaw = Number(g?.min_selections ?? 0);
        const normalizedMin = Number.isFinite(minSelRaw) && minSelRaw > 0
          ? Math.min(Math.floor(minSelRaw), normalizedMax)
          : 0;

        const groupName = String(g?.name || 'Options').trim() || 'Options';
        const group = {
          name: groupName,
          minSelections: normalizedMin,
          maxSelections: normalizedMax,
          options,
        };
        groups.push(group);

        for (const opt of options) {
          optionToGroup.set(normalizeModifier(opt), group);
        }
      }

      const entry = {
        itemName,
        groups,
        optionToGroup,
      };

      byNameLower.set(normalizeModifier(itemName), entry);

      const squareCatalogId = String(item?.square_catalog_object_id || '').trim();
      if (squareCatalogId) bySquareCatalogId.set(squareCatalogId, entry);

      const cloverItemId = String(item?.clover_item_id || '').trim();
      if (cloverItemId) byCloverItemId.set(cloverItemId, entry);
    }
  }

  return {
    byNameLower,
    bySquareCatalogId,
    byCloverItemId,
  };
}

function findMenuEntryForItem(item, menuIndex) {
  if (!item || !menuIndex) return null;

  const squareCatalogId = String(item?.square_catalog_object_id || '').trim();
  if (squareCatalogId && menuIndex.bySquareCatalogId.has(squareCatalogId)) {
    return menuIndex.bySquareCatalogId.get(squareCatalogId);
  }

  const cloverItemId = String(item?.clover_item_id || '').trim();
  if (cloverItemId && menuIndex.byCloverItemId.has(cloverItemId)) {
    return menuIndex.byCloverItemId.get(cloverItemId);
  }

  const nameLower = normalizeModifier(String(item?.name || ''));
  if (nameLower && menuIndex.byNameLower.has(nameLower)) {
    return menuIndex.byNameLower.get(nameLower);
  }

  return null;
}

function detectMenuSelectionConflicts(modifiers, menuEntry) {
  const selected = asModifierArray(modifiers);
  if (selected.length === 0 || !menuEntry) {
    return { conflicts: [], unmatchedModifiers: selected };
  }

  const selectedByGroup = new Map();
  const unmatchedModifiers = [];

  for (const original of selected) {
    const key = normalizeModifier(original);
    const group = menuEntry.optionToGroup.get(key);
    if (!group) {
      unmatchedModifiers.push(original);
      continue;
    }

    const existing = selectedByGroup.get(group.name) || [];
    const alreadyPicked = existing.some((x) => normalizeModifier(x) === key);
    if (!alreadyPicked) existing.push(original);
    selectedByGroup.set(group.name, existing);
  }

  const conflicts = [];
  for (const group of menuEntry.groups) {
    const picked = selectedByGroup.get(group.name) || [];
    const pickedCount = picked.length;

    if (pickedCount > group.maxSelections) {
      conflicts.push({
        type: 'too_many_in_group',
        group: group.name,
        maxSelections: group.maxSelections,
        selectedOptions: picked,
        message: `Pick up to ${group.maxSelections} in ${group.name}. You picked: ${picked.join(', ')}.`,
      });
    }

    if (group.minSelections > 0 && pickedCount < group.minSelections) {
      conflicts.push({
        type: 'too_few_in_group',
        group: group.name,
        minSelections: group.minSelections,
        currentSelections: pickedCount,
        message: `Pick ${group.minSelections} in ${group.name}. I have ${pickedCount} right now.`,
      });
    }
  }

  return { conflicts, unmatchedModifiers };
}

/**
 * Build a lookup map from conflict rules.
 * Returns a Map where each modifier maps to its conflict group.
 */
function buildConflictMap(conflictRules) {
  const conflictMap = new Map();

  for (const rule of conflictRules) {
    const normalizedModifiers = rule.modifiers.map(normalizeModifier);
    for (const mod of normalizedModifiers) {
      conflictMap.set(mod, {
        group: rule.group,
        conflictsWith: normalizedModifiers.filter(m => m !== mod),
      });
    }
  }

  return conflictMap;
}

/**
 * Get conflict rules for a restaurant.
 * Falls back to default rules if no restaurant-specific rules exist.
 */
export async function getConflictRules(restaurantId) {
  if (!restaurantId) {
    return DEFAULT_CONFLICT_RULES;
  }

  try {
    const result = await query(`
      SELECT modifier_conflict_rules
      FROM restaurant_menu_cache
      WHERE restaurant_id = $1
      ORDER BY last_synced_at DESC
      LIMIT 1
    `, [restaurantId]);

    if (result.rows.length > 0 && result.rows[0].modifier_conflict_rules) {
      const rules = result.rows[0].modifier_conflict_rules;
      // If restaurant has custom rules, use them; otherwise use defaults
      if (Array.isArray(rules) && rules.length > 0) {
        return rules;
      }
    }

    return DEFAULT_CONFLICT_RULES;
  } catch (err) {
    console.error('Error fetching conflict rules:', err);
    return DEFAULT_CONFLICT_RULES;
  }
}

async function getModifierValidationContext(restaurantId) {
  if (!restaurantId) {
    return {
      conflictRules: DEFAULT_CONFLICT_RULES,
      menuIndex: null,
    };
  }

  try {
    const result = await query(`
      SELECT modifier_conflict_rules, menu_data
      FROM restaurant_menu_cache
      WHERE restaurant_id = $1
      ORDER BY last_synced_at DESC
      LIMIT 1
    `, [restaurantId]);

    const row = result.rows?.[0] || null;
    let conflictRules = DEFAULT_CONFLICT_RULES;
    if (Array.isArray(row?.modifier_conflict_rules) && row.modifier_conflict_rules.length > 0) {
      conflictRules = row.modifier_conflict_rules;
    }

    const menuIndex = row?.menu_data ? buildMenuModifierIndex(row.menu_data) : null;
    return { conflictRules, menuIndex };
  } catch (err) {
    console.error('Error building modifier validation context:', err);
    return {
      conflictRules: DEFAULT_CONFLICT_RULES,
      menuIndex: null,
    };
  }
}

/**
 * Detect conflicts within a single item's modifiers.
 *
 * @param {string[]} modifiers - Array of modifier strings for an item
 * @param {object[]} conflictRules - Array of conflict rule objects
 * @returns {object[]} Array of detected conflicts
 */
export function detectItemConflicts(modifiers, conflictRules) {
  if (!modifiers || modifiers.length < 2) {
    return [];
  }

  const conflictMap = buildConflictMap(conflictRules);
  const normalizedModifiers = modifiers.map(normalizeModifier);
  const conflicts = [];

  // Check each pair of modifiers for conflicts
  for (let i = 0; i < normalizedModifiers.length; i++) {
    const mod1 = normalizedModifiers[i];
    const mod1Info = conflictMap.get(mod1);

    if (!mod1Info) continue;

    for (let j = i + 1; j < normalizedModifiers.length; j++) {
      const mod2 = normalizedModifiers[j];

      if (mod1Info.conflictsWith.includes(mod2)) {
        conflicts.push({
          group: mod1Info.group,
          modifier1: modifiers[i], // Return original (non-normalized) modifiers
          modifier2: modifiers[j],
          message: `"${modifiers[i]}" and "${modifiers[j]}" conflict - please choose one`,
        });
      }
    }
  }

  return conflicts;
}

/**
 * Detect conflicts in an entire order (multiple items).
 *
 * @param {object[]} normalizedItems - Array of normalized order items with modifiers
 * @param {string} restaurantId - Restaurant UUID (optional)
 * @returns {Promise<object>} Object with conflicts array and hasConflicts boolean
 */
export async function detectOrderConflicts(normalizedItems, restaurantId) {
  if (!normalizedItems || normalizedItems.length === 0) {
    return { conflicts: [], hasConflicts: false };
  }

  const { conflictRules, menuIndex } = await getModifierValidationContext(restaurantId);
  const allConflicts = [];

  for (const item of normalizedItems) {
    if (!item.modifiers || item.modifiers.length === 0) {
      continue;
    }

    let itemConflicts = [];
    const menuEntry = findMenuEntryForItem(item, menuIndex);

    if (menuEntry) {
      const { conflicts: menuConflicts, unmatchedModifiers } = detectMenuSelectionConflicts(item.modifiers, menuEntry);
      itemConflicts.push(...menuConflicts);

      // Keep legacy text conflict detection only for modifiers that are not known menu options.
      if (unmatchedModifiers.length >= 2) {
        const legacyConflicts = detectItemConflicts(unmatchedModifiers, conflictRules).map((c) => ({
          ...c,
          type: 'legacy_pair_conflict',
        }));
        itemConflicts.push(...legacyConflicts);
      }
    } else {
      itemConflicts = detectItemConflicts(item.modifiers, conflictRules).map((c) => ({
        ...c,
        type: 'legacy_pair_conflict',
      }));
    }

    if (itemConflicts.length > 0) {
      allConflicts.push({
        itemName: item.name,
        quantity: item.quantity || 1,
        conflicts: itemConflicts,
      });
    }
  }

  return {
    conflicts: allConflicts,
    hasConflicts: allConflicts.length > 0,
  };
}

/**
 * Format conflict warnings for SMS message.
 *
 * @param {object[]} conflictItems - Array of items with conflicts from detectOrderConflicts
 * @returns {string} Formatted conflict warning message
 */
export function formatConflictWarning(conflictItems) {
  if (!conflictItems || conflictItems.length === 0) {
    return '';
  }

  const warnings = conflictItems.map(item => {
    const conflictMessages = item.conflicts.map((c) => {
      if (c.type === 'too_many_in_group') {
        return `  • ${c.group}: pick up to ${c.maxSelections}. You picked ${c.selectedOptions.join(', ')}.`;
      }
      if (c.type === 'too_few_in_group') {
        return `  • ${c.group}: pick ${c.minSelections}. I only have ${c.currentSelections}.`;
      }
      if (c.modifier1 && c.modifier2) {
        return `  • "${c.modifier1}" and "${c.modifier2}" do not go together. Please pick one.`;
      }
      return `  • ${String(c.message || 'Please update your choices.')}`;
    }).join('\n');
    return `${item.itemName}:\n${conflictMessages}`;
  });

  return `\n\nOne quick menu fix:\n${warnings.join('\n\n')}\n\nPlease text your choice, and I will keep going.`;
}

export default {
  detectItemConflicts,
  detectOrderConflicts,
  formatConflictWarning,
  getConflictRules,
  DEFAULT_CONFLICT_RULES,
};

export const __modifierConflictTest = {
  normalizeModifier,
  buildMenuModifierIndex,
  findMenuEntryForItem,
  detectMenuSelectionConflicts,
};

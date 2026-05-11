/**
 * Order Matcher
 *
 * Uses the ordering-site menu and customer free-text order to produce
 * normalized items (name, quantity, modifiers) for agent pre-confirmation.
 * Also checks item availability, suggests alternatives for unavailable items,
 * and detects conflicting modifiers.
 */

import { generateJSONCompletion } from './openrouter.js';
import { query } from '../db/pool.js';
import { detectOrderConflicts } from './modifier-conflict-detector.js';

const MAX_MENU_ITEMS = 60;
const DEFAULT_MATCH_THRESHOLD = 0.35;
const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_UNAVAILABLE_REASON = 'Out of stock on POS';

const NORMALIZATION_REPLACEMENTS = new Map([
  ['chix', 'chicken'],
  ['chkn', 'chicken'],
  ['veg', 'vegetable'],
  ['veggie', 'vegetable'],
  ['lg', 'large'],
  ['sm', 'small'],
  ['bbq', 'barbecue'],
  ['xtra', 'extra'],
]);

export function levenshteinDistance(a, b) {
  const source = String(a ?? '');
  const target = String(b ?? '');

  if (source === target) return 0;
  if (source.length === 0) return target.length;
  if (target.length === 0) return source.length;

  const previous = Array.from({ length: target.length + 1 }, (_, i) => i);
  const current = new Array(target.length + 1);

  for (let i = 1; i <= source.length; i += 1) {
    current[0] = i;

    for (let j = 1; j <= target.length; j += 1) {
      const substitutionCost = source[i - 1] === target[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1, // deletion
        current[j - 1] + 1, // insertion
        previous[j - 1] + substitutionCost, // substitution
      );
    }

    for (let j = 0; j <= target.length; j += 1) {
      previous[j] = current[j];
    }
  }

  return previous[target.length];
}

export function similarityScore(a, b) {
  const source = String(a ?? '');
  const target = String(b ?? '');

  if (source.length === 0 || target.length === 0) {
    return 0;
  }

  const maxLength = Math.max(source.length, target.length);
  const distance = levenshteinDistance(source, target);
  return Math.max(0, 1 - (distance / maxLength));
}

export function normalizeText(value) {
  if (!value || typeof value !== 'string') return '';

  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word) => NORMALIZATION_REPLACEMENTS.get(word) || word)
    .join(' ');
}

export function fuzzyMatchMenuItems(queryText, menuItems, options = {}) {
  if (!queryText || !Array.isArray(menuItems) || menuItems.length === 0) {
    return [];
  }

  const normalizedQuery = normalizeText(queryText);
  if (!normalizedQuery) return [];

  const threshold = options.threshold ?? DEFAULT_MATCH_THRESHOLD;
  const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
  const queryTokens = normalizedQuery.split(' ').filter(Boolean);

  const matches = [];

  for (const item of menuItems) {
    if (!item || typeof item.name !== 'string') continue;

    const normalizedName = normalizeText(item.name);
    if (!normalizedName) continue;

    const nameTokens = normalizedName.split(' ').filter(Boolean);

    const base = similarityScore(normalizedQuery, normalizedName);
    const overlapCount = queryTokens.filter((token) => nameTokens.includes(token)).length;
    const overlapScore = queryTokens.length > 0 ? overlapCount / queryTokens.length : 0;
    const containsBoost = normalizedName.includes(normalizedQuery) || normalizedQuery.includes(normalizedName) ? 0.15 : 0;

    let tokenFuzzyScore = 0;
    const significantQueryTokens = queryTokens.filter((token) => token.length > 2);
    if (significantQueryTokens.length > 0) {
      let tokenScoreSum = 0;
      for (const queryToken of significantQueryTokens) {
        let bestTokenScore = 0;
        for (const nameToken of nameTokens) {
          bestTokenScore = Math.max(bestTokenScore, similarityScore(queryToken, nameToken));
        }
        tokenScoreSum += bestTokenScore;
      }
      tokenFuzzyScore = tokenScoreSum / significantQueryTokens.length;
    }

    const score = Math.min(
      1,
      (base * 0.45) +
      (overlapScore * 0.3) +
      (tokenFuzzyScore * 0.25) +
      containsBoost,
    );

    if (score >= threshold) {
      matches.push({ item, score });
    }
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}

export function findBestMatch(queryText, menuItems, threshold = 0.5) {
  const [bestMatch] = fuzzyMatchMenuItems(queryText, menuItems, {
    threshold,
    maxResults: 1,
  });
  return bestMatch || null;
}

function generateFuzzySuggestions(orderText, menuItems) {
  if (!orderText || !Array.isArray(menuItems) || menuItems.length === 0) {
    return '';
  }

  const candidateSegments = orderText
    .split(/\band\b|,|\+/i)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 1)
    .slice(0, 6);

  const segments = candidateSegments.length > 0 ? candidateSegments : [orderText];
  const suggestions = [];
  const usedItems = new Set();

  for (const segment of segments) {
    // Lower threshold than the core matcher: these are *hints* to help the LLM,
    // especially for abbreviated customer text like "chung kids".
    const matches = fuzzyMatchMenuItems(segment, menuItems, {
      threshold: 0.25,
      maxResults: 3,
    });
    if (!matches || matches.length === 0) continue;

    const lineParts = [];
    for (const m of matches) {
      if (!m?.item?.name) continue;
      if (usedItems.has(m.item.name)) continue;
      usedItems.add(m.item.name);
      lineParts.push(`"${m.item.name}" (score: ${m.score.toFixed(2)})`);
    }
    if (lineParts.length === 0) continue;

    suggestions.push(`- "${segment}" -> ${lineParts.join(', ')}`);
  }

  return suggestions.join('\n');
}

function extractOrderSegments(orderText) {
  const text = String(orderText || '').trim();
  if (!text) return [];
  const candidateSegments = text
    .split(/\band\b|,|\+/i)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 1)
    .slice(0, 6);
  return candidateSegments.length > 0 ? candidateSegments : [text];
}

function buildCloverCandidateSubsetForPrompt({ orderText, cloverMeta, maxCandidates = 12 } = {}) {
  if (!cloverMeta || !Array.isArray(cloverMeta.itemsForPrompt) || cloverMeta.itemsForPrompt.length === 0) {
    return [];
  }

  const segments = extractOrderSegments(orderText);
  const scored = [];
  for (const segment of segments) {
    const matches = fuzzyMatchMenuItems(segment, cloverMeta.itemsForPrompt, { threshold: 0.0, maxResults: 8 });
    for (const m of matches) {
      if (!m?.item?.name) continue;
      scored.push(m);
    }
  }

  // Sort by score, de-dupe by name, cap.
  scored.sort((a, b) => (b.score || 0) - (a.score || 0));
  const seen = new Set();
  const picked = [];
  for (const m of scored) {
    const name = String(m.item.name);
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push({ name, score: m.score, item: m.item });
    if (picked.length >= maxCandidates) break;
  }

  return picked.map((p) => {
    const nameLower = String(p.name).toLowerCase();
    const meta = cloverMeta.metaByNameLower?.get?.(nameLower) || null;
    const groups = Array.isArray(meta?.modifierGroups) ? meta.modifierGroups : [];
    return {
      name: p.name,
      category: p.item?.category || null,
      description: p.item?.description || null,
      price_cents: p.item?.price_cents ?? null,
      match_score: typeof p.score === 'number' ? Number(p.score.toFixed(3)) : null,
      modifier_groups: groups.map((g) => ({
        name: g?.name || 'Modifiers',
        required: Boolean(g?.required),
        min_selections: Number(g?.min_selections ?? 0) || 0,
        max_selections: Number(g?.max_selections ?? 0) || 0,
        options: Array.isArray(g?.options) ? g.options.map((o) => String(o?.name || '')).filter(Boolean) : [],
      })),
    };
  });
}

/**
 * Fetch unavailable items for a restaurant
 */
export function buildEffectiveUnavailableItems({
  menuData = null,
} = {}) {
  const unavailableMap = new Map();

  // Auto out-of-stock from the cached POS menu.
  if (menuData && Array.isArray(menuData.categories)) {
    for (const category of menuData.categories) {
      if (!category || !Array.isArray(category.items)) continue;

      for (const item of category.items) {
        if (!item || typeof item.name !== 'string') continue;

        const key = item.name.toLowerCase();
        if (!key) continue;

        // Prefer snake_case, but accept camelCase defensively.
        const autoOutOfStock = Boolean(item.out_of_stock ?? item.outOfStock);
        if (autoOutOfStock) {
          unavailableMap.set(key, DEFAULT_UNAVAILABLE_REASON);
        }
      }
    }
  }

  return unavailableMap;
}

async function getUnavailableItems(restaurantId, posType) {
  if (!restaurantId) return new Map();
  if (!posType) return new Map();

  try {
    let menuData = null;
    try {
      const menuCacheResult = await query(`
        SELECT menu_data
        FROM restaurant_menu_cache
        WHERE restaurant_id = $1 AND pos_type = $2
        LIMIT 1
      `, [restaurantId, posType]);

      menuData = menuCacheResult.rows?.[0]?.menu_data ?? null;
    } catch (err) {
      console.error('Error fetching menu cache for out-of-stock:', err);
    }

    return buildEffectiveUnavailableItems({
      menuData,
    });
  } catch (err) {
    console.error('Error fetching unavailable items:', err);
    return new Map();
  }
}

/**
 * Find similar available items to suggest as alternatives
 */
function findAlternatives(unavailableName, allMenuItems, unavailableSet, maxSuggestions = 2) {
  const unavailableLower = unavailableName.toLowerCase();
  const alternatives = [];

  // Find items in the same category or with similar names
  for (const item of allMenuItems) {
    const itemNameLower = item.name.toLowerCase();
    // Skip if this item is also unavailable
    if (unavailableSet.has(itemNameLower)) continue;

    // Simple similarity check: shares words or is in same category
    const unavailableWords = unavailableLower.split(/\s+/);
    const itemWords = itemNameLower.split(/\s+/);
    const sharedWords = unavailableWords.filter(w => itemWords.includes(w) && w.length > 2);

    if (sharedWords.length > 0) {
      alternatives.push({
        name: item.name,
        category: item.category,
        price_cents: item.price_cents,
        similarity: sharedWords.length,
      });
    }
  }

  // Sort by similarity and return top suggestions
  return alternatives
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, maxSuggestions)
    .map(a => ({ name: a.name, category: a.category, price_cents: a.price_cents }));
}

function flattenSquareMenu(menuData) {
  const metaByNameLower = new Map();
  const itemsForPrompt = [];

  const categories = Array.isArray(menuData?.categories) ? menuData.categories : [];
  for (const cat of categories) {
    const categoryName = String(cat?.name || '').trim() || 'Uncategorized';
    const items = Array.isArray(cat?.items) ? cat.items : [];

    for (const item of items) {
      const name = String(item?.name || '').trim();
      if (!name) continue;

      const modifierGroups = Array.isArray(item?.modifiers) ? item.modifiers : [];
      const modifierOptionNames = [];

      const modifierOptionsByNameLower = new Map();
      const modifierOptionListIdByNameLower = new Map();
      const variationOptionsByNameLower = new Map();

      for (const group of modifierGroups) {
        const options = Array.isArray(group?.options) ? group.options : [];
        for (const opt of options) {
          const optName = String(opt?.name || '').trim();
          if (!optName) continue;
          modifierOptionNames.push(optName);

          if (opt?.square_modifier_id) {
            modifierOptionsByNameLower.set(optName.toLowerCase(), {
              name: optName,
              square_modifier_id: opt.square_modifier_id,
              price_cents: opt.price_cents ?? 0,
            });
            if (group?.square_modifier_list_id) {
              modifierOptionListIdByNameLower.set(optName.toLowerCase(), group.square_modifier_list_id);
            }
          }

          if (opt?.square_variation_id) {
            variationOptionsByNameLower.set(optName.toLowerCase(), {
              name: optName,
              square_variation_id: opt.square_variation_id,
              price_cents: opt.price_cents ?? 0,
            });
          }
        }
      }

      metaByNameLower.set(name.toLowerCase(), {
        square_catalog_object_id: item?.square_catalog_object_id || null,
        square_variation_id: item?.square_variation_id || null,
        price_cents: item?.price_cents ?? null,
        modifierOptionsByNameLower,
        modifierOptionListIdByNameLower,
        variationOptionsByNameLower,
        modifierGroups: modifierGroups
          .filter((g) => g?.square_modifier_list_id && Array.isArray(g?.options))
          .map((g) => ({
            name: g?.name || 'Modifiers',
            square_modifier_list_id: g.square_modifier_list_id,
            required: Boolean(g?.required),
            min_selections: Number(g?.min_selections ?? 0) || 0,
            max_selections: Number(g?.max_selections ?? 0) || 0,
            options: (g.options || [])
              .filter((o) => o?.square_modifier_id && o?.name)
              .map((o) => ({
                name: String(o.name),
                square_modifier_id: o.square_modifier_id,
                price_cents: o.price_cents ?? 0,
              })),
          })),
      });

      itemsForPrompt.push({
        name,
        description: item?.description || null,
        category: item?.category || categoryName,
        price_cents: item?.price_cents ?? null,
        modifiers: modifierOptionNames,
      });
    }
  }

  return { itemsForPrompt, metaByNameLower };
}

function tokensFromText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function chooseBestSquareModifierOption({ group, orderTextTokens, selectedNamesLower }) {
  const options = Array.isArray(group?.options) ? group.options : [];
  if (options.length === 0) return null;

  const preferredNames = new Set(['regular', 'default', 'standard', 'original', 'classic', 'normal']);

  let best = null;
  let bestScore = -Infinity;

  for (const opt of options) {
    const name = String(opt?.name || '').trim();
    if (!name) continue;
    const nameLower = name.toLowerCase();
    if (selectedNamesLower.has(nameLower)) continue;

    const nameTokens = tokensFromText(name);
    const overlap = nameTokens.filter((t) => orderTextTokens.includes(t)).length;
    // Only treat "regular/default" as preferred when the customer didn't mention a choice.
    const preferredBoost = preferredNames.has(nameLower) ? 1 : 0;
    const pricePenalty = Number(opt?.price_cents ?? 0) / 10000; // small bias toward cheaper required defaults

    // Prioritize text overlap heavily. If the customer said "spicy", we must not default to "regular".
    const score = (overlap * 10) + preferredBoost - pricePenalty;
    if (score > bestScore) {
      bestScore = score;
      best = {
        name,
        square_modifier_id: opt.square_modifier_id,
        square_modifier_list_id: group.square_modifier_list_id,
        price_cents: opt.price_cents ?? 0,
      };
    }
  }

  return best;
}

function fillMissingRequiredSquareModifiers(normalizedItems, metaByNameLower, orderText) {
  const orderTextTokens = tokensFromText(orderText);
  const out = normalizedItems.map((item) => ({ ...item }));

  for (const item of out) {
    const nameLower = String(item?.name || '').toLowerCase();
    const meta = metaByNameLower.get(nameLower);
    if (!meta) continue;

    const groups = Array.isArray(meta.modifierGroups) ? meta.modifierGroups : [];
    if (groups.length === 0) continue;

    const squareMods = Array.isArray(item.square_modifiers) ? [...item.square_modifiers] : [];
    const existingByListId = new Map();
    for (const mod of squareMods) {
      const listId = mod?.square_modifier_list_id;
      if (!listId) continue;
      const arr = existingByListId.get(listId) || [];
      arr.push(mod);
      existingByListId.set(listId, arr);
    }

    const modifiersStrings = Array.isArray(item.modifiers) ? [...item.modifiers] : [];
    const selectedNamesLower = new Set(modifiersStrings.map((m) => String(m || '').toLowerCase()).filter(Boolean));

    for (const group of groups) {
      const minSel = Number(group?.min_selections ?? 0) || 0;
      if (minSel <= 0) continue;

      const listId = group.square_modifier_list_id;
      const existingCount = (existingByListId.get(listId) || []).length;
      const missing = Math.max(0, minSel - existingCount);
      if (missing === 0) continue;

      for (let i = 0; i < missing; i += 1) {
        const chosen = chooseBestSquareModifierOption({
          group,
          orderTextTokens,
          selectedNamesLower,
        });
        if (!chosen) break;

        squareMods.push(chosen);
        existingByListId.set(listId, [...(existingByListId.get(listId) || []), chosen]);

        if (!selectedNamesLower.has(chosen.name.toLowerCase())) {
          modifiersStrings.push(chosen.name);
          selectedNamesLower.add(chosen.name.toLowerCase());
        }
      }
    }

    if (squareMods.length > 0) item.square_modifiers = squareMods;
    if (modifiersStrings.length > 0) item.modifiers = modifiersStrings;
  }

  return out;
}

function applySquareIdsToNormalizedItems(normalizedItems, itemsForPrompt, metaByNameLower) {
  if (!Array.isArray(normalizedItems)) return [];

  const out = normalizedItems.map((item) => ({ ...item }));

  for (const item of out) {
    const nameLower = String(item?.name || '').toLowerCase();
    let meta = metaByNameLower.get(nameLower) || null;

    if (!meta && item?.name) {
      const best = findBestMatch(item.name, itemsForPrompt, 0.35);
      if (best?.item?.name) {
        meta = metaByNameLower.get(best.item.name.toLowerCase()) || null;
        if (meta) {
          item.matched_from = item.matched_from || item.name;
          item.name = best.item.name;
        }
      }
    }

    if (!meta) continue;

    item.square_catalog_object_id = meta.square_catalog_object_id;
    item.square_variation_id = meta.square_variation_id;
    if (item.price_cents == null && meta.price_cents != null) {
      item.price_cents = meta.price_cents;
    }

    const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];

    // If the LLM selected a variation option, override square_variation_id accordingly.
    for (const mod of modifiers) {
      const key = String(mod || '').toLowerCase();
      const v = meta.variationOptionsByNameLower.get(key);
      if (v?.square_variation_id) {
        item.square_variation_id = v.square_variation_id;
        break;
      }
    }

    // Attach Square modifier IDs without changing the existing `modifiers` string array.
    const squareModifiers = [];
    for (const mod of modifiers) {
      const key = String(mod || '').toLowerCase();
      const opt = meta.modifierOptionsByNameLower.get(key);
      if (opt?.square_modifier_id) {
        squareModifiers.push({
          name: opt.name,
          square_modifier_id: opt.square_modifier_id,
          square_modifier_list_id: meta.modifierOptionListIdByNameLower.get(key) || null,
          price_cents: opt.price_cents ?? 0,
        });
      }
    }

    if (squareModifiers.length > 0) {
      item.square_modifiers = squareModifiers;
    }
  }

  return out;
}

function flattenCloverMenu(menuData) {
  const metaByNameLower = new Map();
  const itemsForPrompt = [];

  const categories = Array.isArray(menuData?.categories) ? menuData.categories : [];
  for (const cat of categories) {
    const categoryName = String(cat?.name || '').trim() || 'Uncategorized';
    const items = Array.isArray(cat?.items) ? cat.items : [];

    for (const item of items) {
      const name = String(item?.name || '').trim();
      if (!name) continue;

      const modifierGroups = Array.isArray(item?.modifiers) ? item.modifiers : [];
      const modifierOptionNames = [];
      const modifierOptionsByNameLower = new Map();
      const modifierOptionGroupIdByNameLower = new Map();

      for (const group of modifierGroups) {
        const groupId = group?.clover_modifier_group_id ? String(group.clover_modifier_group_id) : null;
        const options = Array.isArray(group?.options) ? group.options : [];
        for (const opt of options) {
          const optName = String(opt?.name || '').trim();
          if (!optName) continue;
          modifierOptionNames.push(optName);
          if (opt?.clover_modifier_id) {
            modifierOptionsByNameLower.set(optName.toLowerCase(), {
              name: optName,
              clover_modifier_id: String(opt.clover_modifier_id),
              price_cents: opt.price_cents ?? 0,
            });
            if (groupId) {
              modifierOptionGroupIdByNameLower.set(optName.toLowerCase(), groupId);
            }
          }
        }
      }

      metaByNameLower.set(name.toLowerCase(), {
        clover_item_id: item?.clover_item_id ? String(item.clover_item_id) : null,
        price_cents: item?.price_cents ?? null,
        modifierOptionsByNameLower,
        modifierOptionGroupIdByNameLower,
        modifierGroups: modifierGroups
          .filter((g) => g?.clover_modifier_group_id && Array.isArray(g?.options))
          .map((g) => ({
            name: g?.name || 'Modifiers',
            clover_modifier_group_id: String(g.clover_modifier_group_id),
            required: Boolean(g?.required),
            min_selections: Number(g?.min_selections ?? 0) || 0,
            max_selections: Number(g?.max_selections ?? 0) || 0,
            options: (g.options || [])
              .filter((o) => o?.clover_modifier_id && o?.name)
              .map((o) => ({
                name: String(o.name),
                clover_modifier_id: String(o.clover_modifier_id),
                price_cents: o.price_cents ?? 0,
              })),
          })),
      });

      itemsForPrompt.push({
        name,
        description: item?.description || null,
        category: item?.category || categoryName,
        price_cents: item?.price_cents ?? null,
        modifiers: modifierOptionNames,
      });
    }
  }

  return { itemsForPrompt, metaByNameLower };
}

function chooseBestCloverModifierOption({ group, orderTextTokens, selectedNamesLower }) {
  const options = Array.isArray(group?.options) ? group.options : [];
  if (options.length === 0) return null;

  const preferredNames = new Set(['regular', 'default', 'standard', 'original', 'classic', 'normal']);

  let best = null;
  let bestScore = -Infinity;

  for (const opt of options) {
    const name = String(opt?.name || '').trim();
    if (!name) continue;
    const nameLower = name.toLowerCase();
    if (selectedNamesLower.has(nameLower)) continue;

    const nameTokens = tokensFromText(name);
    const overlap = nameTokens.filter((t) => orderTextTokens.includes(t)).length;
    const preferredBoost = preferredNames.has(nameLower) ? 1 : 0;
    const pricePenalty = Number(opt?.price_cents ?? 0) / 10000;

    const score = (overlap * 10) + preferredBoost - pricePenalty;
    if (score > bestScore) {
      bestScore = score;
      best = {
        name,
        clover_modifier_id: opt.clover_modifier_id,
        clover_modifier_group_id: group.clover_modifier_group_id,
        price_cents: opt.price_cents ?? 0,
      };
    }
  }

  return best;
}

function fillMissingRequiredCloverModifiers(normalizedItems, metaByNameLower, orderText) {
  const orderTextTokens = tokensFromText(orderText);
  const out = normalizedItems.map((item) => ({ ...item }));

  for (const item of out) {
    const nameLower = String(item?.name || '').toLowerCase();
    const meta = metaByNameLower.get(nameLower);
    if (!meta) continue;

    const groups = Array.isArray(meta.modifierGroups) ? meta.modifierGroups : [];
    if (groups.length === 0) continue;

    const cloverMods = Array.isArray(item.clover_modifiers) ? [...item.clover_modifiers] : [];
    const existingByGroupId = new Map();
    for (const mod of cloverMods) {
      const groupId = mod?.clover_modifier_group_id;
      if (!groupId) continue;
      const arr = existingByGroupId.get(groupId) || [];
      arr.push(mod);
      existingByGroupId.set(groupId, arr);
    }

    const modifiersStrings = Array.isArray(item.modifiers) ? [...item.modifiers] : [];
    const selectedNamesLower = new Set(modifiersStrings.map((m) => String(m || '').toLowerCase()).filter(Boolean));

    for (const group of groups) {
      const minSel = Number(group?.min_selections ?? 0) || 0;
      if (minSel <= 0) continue;

      const groupId = group.clover_modifier_group_id;
      const existingCount = (existingByGroupId.get(groupId) || []).length;
      const missing = Math.max(0, minSel - existingCount);
      if (missing === 0) continue;

      for (let i = 0; i < missing; i += 1) {
        const chosen = chooseBestCloverModifierOption({
          group,
          orderTextTokens,
          selectedNamesLower,
        });
        if (!chosen) break;

        cloverMods.push(chosen);
        existingByGroupId.set(groupId, [...(existingByGroupId.get(groupId) || []), chosen]);

        if (!selectedNamesLower.has(chosen.name.toLowerCase())) {
          modifiersStrings.push(chosen.name);
          selectedNamesLower.add(chosen.name.toLowerCase());
        }
      }
    }

    if (cloverMods.length > 0) item.clover_modifiers = cloverMods;
    if (modifiersStrings.length > 0) item.modifiers = modifiersStrings;
  }

  return out;
}

function applyCloverIdsToNormalizedItems(normalizedItems, itemsForPrompt, metaByNameLower) {
  if (!Array.isArray(normalizedItems)) return [];

  function stripLeadingSizePrefix(text) {
    const raw = String(text || '').trim();
    if (!raw) return raw;

    // Common size adjectives often get baked into the item name by the LLM (e.g. "Medium Kids Meal").
    // For Clover, size is usually represented as a modifier option, not part of the base item name.
    // We strip only very common prefixes to improve fuzzy matching, but keep the original text as a candidate.
    return raw.replace(
      /^\s*(?:size\s+)?(?:xs|sm(?:all)?|md|med(?:ium)?|lg|lrg|large|xl|extra\s+large)\s+/i,
      '',
    );
  }

  function cloverNameCandidates(item) {
    const cands = [];
    const name = String(item?.name || '').trim();
    const matchedFrom = String(item?.matched_from || '').trim();

    if (name) cands.push(name);
    if (matchedFrom && matchedFrom.toLowerCase() !== name.toLowerCase()) cands.push(matchedFrom);

    const stripped = stripLeadingSizePrefix(name);
    if (stripped && stripped.toLowerCase() !== name.toLowerCase()) cands.push(stripped);

    const strippedMatched = stripLeadingSizePrefix(matchedFrom);
    if (
      strippedMatched &&
      strippedMatched.toLowerCase() !== matchedFrom.toLowerCase() &&
      strippedMatched.toLowerCase() !== name.toLowerCase()
    ) {
      cands.push(strippedMatched);
    }

    // De-dupe while preserving order.
    const seen = new Set();
    return cands.filter((t) => {
      const key = t.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const out = normalizedItems.map((item) => ({ ...item }));

  for (const item of out) {
    const nameLower = String(item?.name || '').toLowerCase();
    let meta = metaByNameLower.get(nameLower) || null;

    if (!meta) {
      let best = null;
      for (const cand of cloverNameCandidates(item)) {
        const m = findBestMatch(cand, itemsForPrompt, 0.25);
        if (m && (!best || m.score > best.score)) best = m;
      }

      if (best?.item?.name) {
        meta = metaByNameLower.get(best.item.name.toLowerCase()) || null;
        if (meta) {
          item.matched_from = item.matched_from || item.name;
          item.name = best.item.name;
        }
      }
    }

    if (!meta) continue;

    item.clover_item_id = meta.clover_item_id;
    if (item.price_cents == null && meta.price_cents != null) {
      item.price_cents = meta.price_cents;
    }

    const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];
    const cloverModifiers = [];

    for (const mod of modifiers) {
      const key = String(mod || '').toLowerCase();
      const opt = meta.modifierOptionsByNameLower.get(key);
      if (opt?.clover_modifier_id) {
        cloverModifiers.push({
          name: opt.name,
          clover_modifier_id: opt.clover_modifier_id,
          clover_modifier_group_id: meta.modifierOptionGroupIdByNameLower.get(key) || null,
          price_cents: opt.price_cents ?? 0,
        });
      }
    }

    if (cloverModifiers.length > 0) {
      item.clover_modifiers = cloverModifiers;
    }
  }

  return out;
}

function parseCountFromName(name) {
  const raw = String(name || '').trim();
  if (!raw) return null;

  // High-confidence: explicit unit markers.
  const unitMatch = raw.match(/\b(\d{1,3})\s*(?:pc|pcs|piece|pieces|ct|count)\b/i);
  if (unitMatch) {
    const count = parseInt(unitMatch[1], 10);
    if (Number.isFinite(count) && count > 0) return { count, kind: 'unit' };
  }

  // Medium-confidence: leading count with a common countable food noun.
  // This handles menus that use names like "12 Wings" without "pc/ct".
  const prefixMatch = raw.match(/^\s*(\d{1,3})\s+([a-z][a-z]+)\b/i);
  if (prefixMatch) {
    const count = parseInt(prefixMatch[1], 10);
    const noun = String(prefixMatch[2] || '').toLowerCase();
    const countNouns = new Set([
      'wings', 'tenders', 'nuggets', 'bites', 'tacos', 'donuts', 'cookies', 'dumplings', 'rolls', 'sliders',
    ]);
    if (Number.isFinite(count) && count > 0 && countNouns.has(noun)) {
      return { count, kind: 'prefix', noun };
    }
  }

  return null;
}

function hasExplicitMultiplier(text) {
  const t = String(text || '').toLowerCase();
  // e.g. "3x", "3 x", "3 orders", "3 order", "3 of"
  return /\b\d+\s*(?:x|orders?\b|of\b)\b/.test(t);
}

// Best-effort correction for an easy-to-make LLM mistake:
// customer says "3 tenders" -> menu item is "3pc Tenders" -> LLM returns quantity=3 (meaning 9 tenders).
// We normalize those cases by treating the count as the item *size*, not the quantity.
export function normalizeCountNamedItemQuantities(normalizedItems, orderText) {
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) return normalizedItems || [];

  return normalizedItems.map((item) => {
    const out = { ...item };
    const qty = Number(out.quantity || 1);
    if (!Number.isFinite(qty) || qty <= 1) return out;

    const parsed = parseCountFromName(out.name);
    if (!parsed) return out;

    // Prefer the segment that generated this match (more precise than whole order text).
    const basisText = String(out.matched_from || orderText || '');

    // If the customer explicitly said "3x" / "3 orders" / etc, don't try to "fix" it.
    if (hasExplicitMultiplier(basisText)) return out;

    // Only correct the specific failure mode: quantity equals the per-item count in the name,
    // and the customer mentioned that same count in the request text.
    const mentionedCount = new RegExp(`\\b${parsed.count}\\b`).test(basisText);
    if (!mentionedCount) return out;

    if (qty === parsed.count) {
      out.quantity = 1;
      out.notes = out.notes
        ? `${out.notes} (qty normalized: interpreted "${parsed.count}" as item size, not quantity)`
        : `qty normalized: interpreted "${parsed.count}" as item size, not quantity`;
    }

    return out;
  });
}

export async function matchOrderToMenu({ orderingUrl, orderText, restaurantName, restaurantId }) {
  if (!orderText) {
    return { normalized_items: [], unavailable_items: [] };
  }

  let orderingSiteType = null;
  try {
    const restaurantResult = await query(
      `SELECT ordering_site_type FROM restaurants WHERE id = $1 LIMIT 1`,
      [restaurantId],
    );
    orderingSiteType = restaurantResult.rows?.[0]?.ordering_site_type || null;
  } catch (err) {
    console.error('Error fetching restaurant ordering_site_type:', err);
  }

  const posType = orderingSiteType === 'square' || orderingSiteType === 'clover'
    ? orderingSiteType
    : null;

  // Only Square/Clover support AI ordering/cart building. Other providers fall back to link ordering.
  if (!posType) {
    return { normalized_items: [], unavailable_items: [] };
  }

  // Fetch menu items and unavailable items in parallel
  const [{ menuItems, squareMeta, cloverMeta }, unavailableMap] = await Promise.all([
    (async () => {
      if (orderingSiteType === 'square') {
        const cacheResult = await query(
          `
            SELECT menu_data
            FROM restaurant_menu_cache
            WHERE restaurant_id = $1 AND pos_type = 'square'
            LIMIT 1
          `,
          [restaurantId],
        );
        const menuData = cacheResult.rows?.[0]?.menu_data || null;
        const flattened = flattenSquareMenu(menuData);
        return { menuItems: flattened.itemsForPrompt, squareMeta: flattened, cloverMeta: null };
      }

      if (orderingSiteType === 'clover') {
        const cacheResult = await query(
          `
            SELECT menu_data
            FROM restaurant_menu_cache
            WHERE restaurant_id = $1 AND pos_type = 'clover'
            LIMIT 1
          `,
          [restaurantId],
        );
        const menuData = cacheResult.rows?.[0]?.menu_data || null;
        const flattened = flattenCloverMenu(menuData);
        return { menuItems: flattened.itemsForPrompt, squareMeta: null, cloverMeta: flattened };
      }

      return { menuItems: [], squareMeta: null, cloverMeta: null };
    })(),
    getUnavailableItems(restaurantId, posType),
  ]);

  const limitedMenu = menuItems.slice(0, MAX_MENU_ITEMS);

  // Generate fuzzy match suggestions to help the LLM
  const fuzzySuggestions = generateFuzzySuggestions(orderText, limitedMenu);

  const systemPrompt = `You are a precise menu matching assistant. Map the customer's order to the closest menu items. Handle misspellings, abbreviations (like "chix" for chicken), and variations.`;

  async function runAiNormalize(systemPromptIn, userPromptIn) {
    const result = await generateJSONCompletion(systemPromptIn, userPromptIn, {
      maxTokens: 900,
      temperature: 0.3,
    });
    return Array.isArray(result?.normalized_items) ? result.normalized_items : (result?.normalized_items || []);
  }

  let userPrompt = `Customer order text:
"${orderText}"

Menu items (truncated to ${MAX_MENU_ITEMS}):
${JSON.stringify(limitedMenu, null, 2)}`;

  // Add fuzzy match suggestions if available
  if (fuzzySuggestions) {
    userPrompt += `

Fuzzy match suggestions (use these to help identify misspelled items):
${fuzzySuggestions}`;
  }

  userPrompt += `

Return JSON only in this format:
{
  "normalized_items": [
    {
      "name": "exact menu item name",
      "quantity": 1,
      "modifiers": ["extra spicy", "no onions"],
      "notes": "optional clarification",
      "price_cents": 950,
      "matched_from": "chix kebab",
      "confidence": 0.0
    }
  ]
}

Rules:
- Handle misspellings and abbreviations (e.g., "chix" = chicken, "falafel wrap" matches "Falafel Pita Wrap").
- Use the fuzzy match suggestions above to help identify correct menu items.
- If item not found, choose the closest reasonable match and note it in "notes".
- quantity must be >=1.
- Include modifiers only if the customer requested or the item requires a choice.
- confidence between 0-1 (rough estimate).
- price_cents from menu if available, else null.`;

  let normalizedItems = await runAiNormalize(systemPrompt, userPrompt);
  if (squareMeta) {
    normalizedItems = applySquareIdsToNormalizedItems(
      normalizedItems,
      squareMeta.itemsForPrompt,
      squareMeta.metaByNameLower,
    );
    normalizedItems = fillMissingRequiredSquareModifiers(
      normalizedItems,
      squareMeta.metaByNameLower,
      orderText,
    );
  }

  if (cloverMeta) {
    normalizedItems = applyCloverIdsToNormalizedItems(
      normalizedItems,
      cloverMeta.itemsForPrompt,
      cloverMeta.metaByNameLower,
    );
    normalizedItems = fillMissingRequiredCloverModifiers(
      normalizedItems,
      cloverMeta.metaByNameLower,
      orderText,
    );

    // Failure-only second pass: if we still don't have item ids (or got no items),
    // ask the LLM again but with a compact "best candidate items + modifier groups/options"
    // subset. This is more reliable for abbreviated text like "spicy chung kids".
    const missingIdsFirstPass = normalizedItems
      .filter((it) => it && !it.clover_item_id && !it.cloverItemId)
      .map((it) => String(it?.name || '').trim())
      .filter(Boolean);

    if ((normalizedItems.length === 0 || missingIdsFirstPass.length > 0) && cloverMeta.itemsForPrompt.length > 0) {
      const candidates = buildCloverCandidateSubsetForPrompt({ orderText, cloverMeta, maxCandidates: 12 });
      if (candidates.length > 0) {
        console.info('[CloverMatch] second_pass_start', {
          restaurantId,
          reason: normalizedItems.length === 0 ? 'empty_normalized_items' : 'missing_item_ids',
          missingCount: missingIdsFirstPass.length,
          candidatesCount: candidates.length,
        });

        const systemPrompt2 = `You are a precise restaurant ordering assistant.\n\nYou will receive the customer's order text and a SHORTLIST of candidate menu items (with modifier groups and option names).\n\nYour job:\n- Pick the most likely menu item(s) from the shortlist.\n- Convert the customer's wording into EXACT menu item names from the shortlist.\n- Convert requested choices (size, spice level, add-ons, etc.) into EXACT modifier OPTION NAMES from the shortlist.\n\nRules:\n- Return JSON only: {\"normalized_items\": [...]}.\n- Item name MUST be exactly one of the candidate item names.\n- Modifiers MUST be exact option names from the candidate item's modifier groups.\n- If the customer implies a choice that isn't an exact option word (e.g. \"spicy\"), choose the closest option from the modifier group's options.\n- If required modifier groups exist and the customer didn't specify, choose a reasonable default option.\n- If uncertain, still choose the closest candidate item and set confidence < 0.6.\n`;

        const userPrompt2 = `Customer order text:\n\"${orderText}\"\n\nCandidate menu items (shortlist):\n${JSON.stringify(candidates, null, 2)}\n\nReturn JSON only in this format:\n{\n  \"normalized_items\": [\n    {\n      \"name\": \"exact candidate menu item name\",\n      \"quantity\": 1,\n      \"modifiers\": [\"exact modifier option name\"],\n      \"notes\": \"optional\",\n      \"price_cents\": 0,\n      \"matched_from\": \"optional\",\n      \"confidence\": 0.0\n    }\n  ]\n}\n`;

        let second = [];
        try {
          second = await runAiNormalize(systemPrompt2, userPrompt2);
        } catch (err) {
          console.warn('[CloverMatch] second_pass_failed', {
            restaurantId,
            error: String(err?.message || err),
          });
          second = [];
        }

        if (Array.isArray(second) && second.length > 0) {
          normalizedItems = applyCloverIdsToNormalizedItems(
            second,
            cloverMeta.itemsForPrompt,
            cloverMeta.metaByNameLower,
          );
          normalizedItems = fillMissingRequiredCloverModifiers(
            normalizedItems,
            cloverMeta.metaByNameLower,
            orderText,
          );
        }
      }
    }

    // Safe debug signal: if Clover matching did not attach ids, log minimal context so
    // Railway logs can show whether cache/matching is the issue (no tokens / no full order text).
    const missingIds = normalizedItems
      .filter((it) => it && !it.clover_item_id && !it.cloverItemId)
      .map((it) => String(it?.name || '').trim())
      .filter(Boolean);
    if (missingIds.length > 0) {
      console.info('[CloverMatch] missing_item_ids', {
        restaurantId,
        missingCount: missingIds.length,
        missingNames: missingIds.slice(0, 5),
        menuItemsCount: Array.isArray(cloverMeta.itemsForPrompt) ? cloverMeta.itemsForPrompt.length : 0,
      });
    }
  }

  normalizedItems = normalizeCountNamedItemQuantities(normalizedItems, orderText);

  // Check each matched item for availability
  const unavailableItems = [];
  const unavailableSet = new Set(unavailableMap.keys());

  for (const item of normalizedItems) {
    const itemNameLower = item.name.toLowerCase();
    if (unavailableMap.has(itemNameLower)) {
      const reason = unavailableMap.get(itemNameLower);
      const alternatives = findAlternatives(item.name, menuItems, unavailableSet);

      unavailableItems.push({
        name: item.name,
        quantity: item.quantity,
        reason,
        alternatives,
      });

      // Mark the item as unavailable in the normalized result
      item.is_unavailable = true;
      item.unavailable_reason = reason;
      item.alternatives = alternatives;
    }
  }

  // Check for modifier conflicts
  const conflictResult = await detectOrderConflicts(normalizedItems, restaurantId);

  return {
    normalized_items: normalizedItems,
    unavailable_items: unavailableItems,
    modifier_conflicts: conflictResult.conflicts,
    has_conflicts: conflictResult.hasConflicts,
  };
}

export default {
  levenshteinDistance,
  similarityScore,
  normalizeText,
  fuzzyMatchMenuItems,
  findBestMatch,
  matchOrderToMenu,
  getUnavailableItems,
  findAlternatives,
};

// Test-only exports (pure helpers). Keep these stable to enable edge-case coverage
// without needing DB/OpenRouter mocks.
export const __squareTest = {
  flattenSquareMenu,
  applySquareIdsToNormalizedItems,
  fillMissingRequiredSquareModifiers,
  chooseBestSquareModifierOption,
  tokensFromText,
};

export const __cloverTest = {
  flattenCloverMenu,
  applyCloverIdsToNormalizedItems,
  fillMissingRequiredCloverModifiers,
  chooseBestCloverModifierOption,
  tokensFromText,
};

// Public exports for other services (e.g., Square modification flow) and tests.
export const squareMatching = {
  flattenSquareMenu,
  applySquareIdsToNormalizedItems,
  fillMissingRequiredSquareModifiers,
};

export const cloverMatching = {
  flattenCloverMenu,
  applyCloverIdsToNormalizedItems,
  fillMissingRequiredCloverModifiers,
};

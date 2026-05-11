import { getSquareClient, getSquareRestaurantConfig } from './square-client.js';

function bigintToNumber(value) {
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'number') return value;
  if (value == null) return 0;
  return Number(value);
}

function moneyToCents(money) {
  const amount = money?.amount;
  if (amount == null) return 0;
  return bigintToNumber(amount);
}

function formatPrice(cents) {
  const value = Number(cents || 0);
  return `$${(value / 100).toFixed(2)}`;
}

function normalizeName(value) {
  return String(value || '').trim();
}

function normalizeKey(value) {
  return normalizeName(value).toLowerCase();
}

function parseSquareSelectionCount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return null;
}

function normalizeSquareMinSelection(value, fallback = 0) {
  const parsed = parseSquareSelectionCount(value);
  if (parsed == null || parsed === -1) return fallback;
  if (parsed < -1) return 0;
  if (parsed <= 0) return 0;
  return parsed;
}

function normalizeSquareMaxSelection(value, fallback = 0) {
  const parsed = parseSquareSelectionCount(value);
  if (parsed == null || parsed === -1) return fallback;
  if (parsed < -1) return 0;
  if (parsed === 0) return 0;
  return parsed;
}

const SQUARE_DAY_TO_OPEN_HOURS_KEY = {
  MON: 'mon',
  TUE: 'tue',
  WED: 'wed',
  THU: 'thu',
  FRI: 'fri',
  SAT: 'sat',
  SUN: 'sun',
};

function buildInventoryOutOfStockMap(counts) {
  // Prefer IN_STOCK quantity; also treat SOLD as unavailable (defensive).
  const map = new Map();
  for (const count of counts) {
    const id = count?.catalogObjectId;
    if (!id) continue;

    const state = String(count?.state || '').toUpperCase();
    const quantityRaw = count?.quantity;
    const quantity = quantityRaw == null ? null : Number.parseFloat(String(quantityRaw));

    const existing = map.get(id) || { inStockQty: null, hasSold: false };
    if (state === 'IN_STOCK' && Number.isFinite(quantity)) {
      existing.inStockQty = quantity;
    }
    if (state === 'SOLD') {
      existing.hasSold = true;
    }
    map.set(id, existing);
  }

  const outOfStock = new Map();
  for (const [id, info] of map.entries()) {
    const isZero = info.inStockQty != null && info.inStockQty <= 0;
    outOfStock.set(id, Boolean(info.hasSold || isZero));
  }
  return outOfStock;
}

function isActiveSoldOutOverrideForLocation(overrides, locationId) {
  if (!locationId) return false;
  if (!Array.isArray(overrides) || overrides.length === 0) return false;

  const nowMs = Date.now();
  for (const ov of overrides) {
    if (!ov) continue;
    if (ov.locationId && String(ov.locationId) !== String(locationId)) continue;
    if (ov.soldOut !== true) continue;

    const until = ov.soldOutValidUntil ? new Date(String(ov.soldOutValidUntil)).getTime() : null;
    if (until != null && Number.isFinite(until) && nowMs > until) {
      // Sold out expired.
      continue;
    }

    return true;
  }

  return false;
}

function parseSquarePartialTimeToMinutes(value) {
  // Square uses partial-time RFC 3339 (e.g., "8:30:00" or "21:00:00").
  if (!value) return null;
  const parts = String(value).trim().split(':');
  if (parts.length < 2) return null;
  const h = Number.parseInt(parts[0], 10);
  const m = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function minutesToHHMM(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) return null;
  const minutes = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function pickBestSquarePeriod(periods) {
  if (!Array.isArray(periods) || periods.length === 0) return null;

  let best = null;
  for (const p of periods) {
    const startMin = parseSquarePartialTimeToMinutes(p?.startLocalTime);
    const endMinRaw = parseSquarePartialTimeToMinutes(p?.endLocalTime);
    if (startMin == null || endMinRaw == null) continue;

    const endMin = endMinRaw <= startMin ? endMinRaw + 24 * 60 : endMinRaw;
    const duration = endMin - startMin;
    if (duration <= 0) continue;

    const candidate = { startMin, endMinRaw, duration };
    if (!best) {
      best = candidate;
      continue;
    }

    if (candidate.duration > best.duration) {
      best = candidate;
      continue;
    }

    if (candidate.duration === best.duration && candidate.startMin < best.startMin) {
      best = candidate;
    }
  }

  return best;
}

function squareBusinessHoursToOpenHours(businessHours) {
  const periods = Array.isArray(businessHours?.periods) ? businessHours.periods : [];
  const byDay = new Map();

  for (const p of periods) {
    const squareDay = String(p?.dayOfWeek || '').toUpperCase().trim();
    const dayKey = SQUARE_DAY_TO_OPEN_HOURS_KEY[squareDay];
    if (!dayKey) continue;
    if (!byDay.has(dayKey)) byDay.set(dayKey, []);
    byDay.get(dayKey).push(p);
  }

  const openHours = {};
  const splitHoursDays = [];
  const allDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  for (const [dayKey, dayPeriods] of byDay.entries()) {
    if (dayPeriods.length > 1) splitHoursDays.push(dayKey);
    const best = pickBestSquarePeriod(dayPeriods);
    if (!best) continue;
    const open = minutesToHHMM(best.startMin);
    const close = minutesToHHMM(best.endMinRaw);
    if (!open || !close) continue;
    openHours[dayKey] = { open, close };
  }

  const validDayCount = Object.keys(openHours).length;
  if (validDayCount === 0) {
    // Square does not guarantee businessHours are set. Do not overwrite Settro hours
    // when Square has no usable data.
    return {
      open_hours: null,
      open_hours_meta: { source: 'square', days_seen: 0 },
    };
  }

  // Square closed days are represented by omission from `periods`.
  // Keep the same semantics in Settro: omitted day => closed day.
  const missingDays = allDays.filter((dayKey) => !openHours[dayKey]);

  return {
    open_hours: openHours,
    open_hours_meta: {
      source: 'square',
      days_seen: validDayCount,
      days_covered: 7,
      coverage_complete: true,
      has_split_hours: splitHoursDays.length > 0,
      split_hours_days: splitHoursDays,
      missing_days: missingDays,
    },
  };
}

function buildSquareMenuFromCatalog({
  objects = [],
  inventoryOutOfStockByVariationId = new Map(),
  locationId = null,
} = {}) {
  const categoriesById = new Map();
  const imagesById = new Map();
  const modifierListsById = new Map();

  for (const obj of objects) {
    if (!obj || !obj.type || !obj.id) continue;
    if (obj.type === 'CATEGORY') {
      categoriesById.set(obj.id, normalizeName(obj.categoryData?.name));
    } else if (obj.type === 'IMAGE') {
      imagesById.set(obj.id, obj.imageData?.url || null);
    } else if (obj.type === 'MODIFIER_LIST') {
      modifierListsById.set(obj.id, obj);
    }
  }

  const categoriesOutByName = new Map();
  let totalItems = 0;

  const itemObjects = objects.filter((o) => o?.type === 'ITEM' && o?.id);

  for (const itemObj of itemObjects) {
    const itemData = itemObj.itemData || {};
    const itemName = normalizeName(itemData.name);
    if (!itemName) continue;

    const description = normalizeName(itemData.description);
    // Square Catalog no longer consistently populates `categoryId` for items. In practice,
    // category assignment is often represented via `categories[]` and/or `reportingCategory`.
    const categoryId =
      itemData.categoryId ||
      itemData.reportingCategory?.id ||
      (Array.isArray(itemData.categories) ? itemData.categories[0]?.id : null) ||
      null;
    const categoryName = categoriesById.get(categoryId) || 'Uncategorized';

    const imageId = Array.isArray(itemData.imageIds) ? itemData.imageIds[0] : null;
    const imageUrl = imageId ? imagesById.get(imageId) : null;

    const variations = Array.isArray(itemData.variations) ? itemData.variations : [];
    const variationInfos = variations
      .filter((v) => v?.id && v?.type === 'ITEM_VARIATION')
      .map((v) => {
        const vName = normalizeName(v.itemVariationData?.name) || 'Regular';
        const cents = moneyToCents(v.itemVariationData?.priceMoney);
        const soldOut = isActiveSoldOutOverrideForLocation(
          v.itemVariationData?.locationOverrides,
          locationId,
        );
        return {
          id: v.id,
          name: vName,
          priceCents: cents,
          soldOut,
        };
      })
      .filter((v) => v.id);

    if (variationInfos.length === 0) {
      continue;
    }

    const defaultVariation =
      variationInfos.find((v) => normalizeKey(v.name) === 'regular') ||
      variationInfos.find((v) => normalizeKey(v.name) === normalizeKey(itemName)) ||
      variationInfos[0];

    const modifierGroups = [];

    // Variations as a required "modifier group" so the hosted menu / matcher can surface them.
    if (variationInfos.length > 1) {
      modifierGroups.push({
        name: 'Variation',
        required: true,
        min_selections: 1,
        max_selections: 1,
        // Not a real Square modifier list. We store option-level variation IDs.
        square_modifier_list_id: null,
        options: variationInfos.map((v) => ({
          name: v.name,
          price_cents: v.priceCents,
          square_modifier_id: null,
          square_variation_id: v.id,
        })),
      });
    }

    // Square modifier lists attached to this item.
    const modifierListInfo = Array.isArray(itemData.modifierListInfo) ? itemData.modifierListInfo : [];
    for (const info of modifierListInfo) {
      const modifierListId = info?.modifierListId;
      if (!modifierListId) continue;
      const listObj = modifierListsById.get(modifierListId);
      const listData = listObj?.modifierListData;
      if (!listObj || !listData) continue;

      const selectionType = String(listData.selectionType || '').toUpperCase();
      const listMinSel = normalizeSquareMinSelection(listData?.minSelectedModifiers, 0);
      const listMaxSel = normalizeSquareMaxSelection(
        listData?.maxSelectedModifiers,
        selectionType === 'SINGLE' ? 1 : 0,
      );
      const minSel = normalizeSquareMinSelection(info?.minSelectedModifiers, listMinSel);
      const maxSel = normalizeSquareMaxSelection(info?.maxSelectedModifiers, listMaxSel);

      const modifiers = Array.isArray(listData.modifiers) ? listData.modifiers : [];
      const options = modifiers
        .filter((m) => m?.id)
        .map((m) => ({
          name: normalizeName(m.modifierData?.name),
          price_cents: moneyToCents(m.modifierData?.priceMoney),
          square_modifier_id: m.id,
        }))
        .filter((opt) => opt.name);

      if (options.length === 0) continue;

      // Hosted menu currently supports each option at most once (no quantity per option UI),
      // so treat unlimited max as the total number of unique options.
      const normalizedMax = maxSel > 0 ? maxSel : options.length;
      const normalizedMin = Math.max(0, Math.min(minSel, normalizedMax));

      modifierGroups.push({
        name: normalizeName(listData.name) || 'Modifiers',
        required: normalizedMin > 0,
        min_selections: normalizedMin,
        max_selections: normalizedMax,
        square_modifier_list_id: modifierListId,
        options,
      });
    }

    // Availability: out_of_stock if ALL variations are out-of-stock.
    const variationOutOfStock = variationInfos.map((v) =>
      Boolean(v.soldOut || inventoryOutOfStockByVariationId.get(v.id))
    );
    const outOfStock = variationOutOfStock.length > 0 && variationOutOfStock.every(Boolean);

    const priceCents = defaultVariation.priceCents;

    const menuItem = {
      name: itemName,
      description: description || null,
      price: formatPrice(priceCents),
      price_cents: priceCents,
      image_url: imageUrl || null,
      category: categoryName,
      out_of_stock: outOfStock,
      square_catalog_object_id: itemObj.id,
      square_variation_id: defaultVariation.id,
      modifiers: modifierGroups,
    };

    if (!categoriesOutByName.has(categoryName)) {
      categoriesOutByName.set(categoryName, { name: categoryName, items: [] });
    }
    categoriesOutByName.get(categoryName).items.push(menuItem);
    totalItems += 1;
  }

  const categories = Array.from(categoriesOutByName.values())
    .map((cat) => ({
      name: cat.name,
      items: cat.items.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    categories,
    total_items: totalItems,
    total_categories: categories.length,
  };
}

export async function syncSquareMenu(restaurantId, options = {}) {
  const client = await getSquareClient(restaurantId, options);
  const config = await getSquareRestaurantConfig(restaurantId, options);
  const locationId = config.square_location_id;
  if (!locationId) {
    throw new Error('Square location missing (ordering_site_config.square_location_id)');
  }

  const objects = [];
  const pageable = await client.catalog.list({
    types: 'ITEM,MODIFIER_LIST,CATEGORY,IMAGE',
  });

  for await (const obj of pageable) {
    objects.push(obj);
  }

  // Collect variation IDs for inventory counts.
  const variationIds = [];
  for (const obj of objects) {
    if (obj?.type !== 'ITEM') continue;
    const variations = obj.itemData?.variations;
    if (!Array.isArray(variations)) continue;
    for (const v of variations) {
      if (v?.id && v?.type === 'ITEM_VARIATION') variationIds.push(v.id);
    }
  }

  const uniqueVariationIds = Array.from(new Set(variationIds));
  const counts = [];
  for (let i = 0; i < uniqueVariationIds.length; i += 100) {
    const batch = uniqueVariationIds.slice(i, i + 100);
    if (batch.length === 0) continue;

    const countPage = await client.inventory.batchGetCounts({
      catalogObjectIds: batch,
      locationIds: [locationId],
    });
    for await (const count of countPage) {
      counts.push(count);
    }
  }

  const inventoryOutOfStockByVariationId = buildInventoryOutOfStockMap(counts);

  const menuData = buildSquareMenuFromCatalog({
    objects,
    inventoryOutOfStockByVariationId,
    locationId,
  });

  let openHoursPayload = { open_hours: null, open_hours_meta: null };
  try {
    const locResp = await client.locations.get({ locationId });
    // Square SDK returns the response body directly (e.g. `{ location, errors? }`),
    // not `{ data: ... }`. Keep this tolerant in case the SDK changes.
    const location =
      locResp?.location ||
      locResp?.data?.location ||
      null;
    const businessHours = location?.businessHours || null;
    openHoursPayload = squareBusinessHoursToOpenHours(businessHours);

    // Keep meta stable and include the chosen location id for debugging.
    if (openHoursPayload?.open_hours_meta && typeof openHoursPayload.open_hours_meta === 'object') {
      openHoursPayload.open_hours_meta.location_id = locationId;
    }
  } catch {
    // Best-effort: menu sync should not fail if hours fetch fails.
    openHoursPayload = { open_hours: null, open_hours_meta: null };
  }

  return {
    menu_data: menuData,
    open_hours: openHoursPayload.open_hours,
    open_hours_meta: openHoursPayload.open_hours_meta,
  };
}

export default {
  syncSquareMenu,
};

// Test-only exports (pure helpers). Avoid importing Square SDK or hitting APIs in unit tests.
export const __squareMenuTest = {
  buildInventoryOutOfStockMap,
  buildSquareMenuFromCatalog,
  squareBusinessHoursToOpenHours,
  moneyToCents,
};

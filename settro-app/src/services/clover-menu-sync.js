import logger from '../lib/logger.js';
import { cloverPlatformFetch } from './clover-client.js';

const CLOVER_DAY_TO_OPEN_HOURS_KEY = {
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
  sunday: 'sun',
};

function normalizeName(value) {
  return String(value || '').trim();
}

function formatPriceFromCents(cents) {
  const n = Number(cents || 0);
  return `$${(n / 100).toFixed(2)}`;
}

function minutesToHHMM(totalMinutes) {
  const n = Number(totalMinutes);
  if (!Number.isFinite(n)) return null;
  const mins = ((Math.floor(n) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function cloverTimeToMinutes(value) {
  if (value == null) return null;

  if (typeof value === 'number') {
    const n = value;
    if (!Number.isFinite(n)) return null;

    // Common "HHMM" integer encodings (e.g. 930 -> 09:30, 1700 -> 17:00)
    if (Number.isInteger(n) && n >= 0 && n <= 2359) {
      const hh = Math.floor(n / 100);
      const mm = n % 100;
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) return hh * 60 + mm;
    }

    // Seconds since midnight (0..86400)
    if (n >= 0 && n <= 86_400) {
      return Math.floor(n / 60);
    }

    // Milliseconds since midnight (0..86400000)
    if (n >= 0 && n <= 86_400_000) {
      return Math.floor(n / 60_000);
    }

    return null;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // "HH:MM" or "H:MM" (optionally with seconds)
  const m = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) {
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (Number.isFinite(hh) && Number.isFinite(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return hh * 60 + mm;
    }
  }

  // "HHMM" (zero-padded or not)
  if (/^\d{3,4}$/.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) return cloverTimeToMinutes(n);
  }

  // Some APIs return "090000" or "09:00:00.000". Be tolerant.
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length === 4) {
    const n = Number(digits);
    if (Number.isFinite(n)) return cloverTimeToMinutes(n);
  }

  return null;
}

function durationMinutes(startMin, endMin) {
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) return null;
  if (startMin === endMin) return 0; // closed-all-day sentinel or zero-length window
  if (endMin > startMin) return endMin - startMin;
  // Overnight window (e.g. 20:00 -> 02:00)
  return (endMin + 1440) - startMin;
}

function pickBestWindow(windows = []) {
  let best = null;
  for (const w of windows) {
    const startMin = w?.startMin;
    const endMin = w?.endMin;
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) continue;
    const dur = durationMinutes(startMin, endMin);
    if (!Number.isFinite(dur) || dur <= 0) continue;
    const candidate = { startMin, endMin, dur };
    if (!best) {
      best = candidate;
      continue;
    }
    if (candidate.dur > best.dur) {
      best = candidate;
      continue;
    }
    if (candidate.dur === best.dur && candidate.startMin < best.startMin) {
      best = candidate;
    }
  }
  return best;
}

export function cloverOpeningHoursToOpenHours(openingHoursElements) {
  const elements = Array.isArray(openingHoursElements)
    ? openingHoursElements
    : openingHoursElements && typeof openingHoursElements === 'object' && Array.isArray(openingHoursElements.elements)
      ? openingHoursElements.elements
      : [];

  if (elements.length === 0) {
    return {
      open_hours: null,
      open_hours_meta: { source: 'clover', days_seen: 0 },
    };
  }

  // Clover can return multiple opening hours sets. Prefer ones that look like the default/business set,
  // otherwise choose the one with the most defined windows.
  let chosen = null;
  let chosenScore = -Infinity;
  for (const el of elements) {
    if (!el || typeof el !== 'object') continue;
    const name = String(el.name || '').toLowerCase();
    let windowsCount = 0;
    for (const dayName of Object.keys(CLOVER_DAY_TO_OPEN_HOURS_KEY)) {
      const dayVal = el[dayName];
      const arr = Array.isArray(dayVal)
        ? dayVal
        : Array.isArray(dayVal?.elements)
          ? dayVal.elements
          : [];
      windowsCount += arr.length;
    }

    let score = windowsCount;
    if (name.includes('business')) score += 25;
    if (name.includes('default')) score += 10;
    if (el.reference && typeof el.reference === 'object') score += 5;

    if (score > chosenScore) {
      chosenScore = score;
      chosen = el;
    }
  }

  if (!chosen) {
    return {
      open_hours: null,
      open_hours_meta: { source: 'clover', days_seen: 0 },
    };
  }

  const openHours = {};
  const splitHoursDays = [];
  const allDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  for (const [dayName, dayKey] of Object.entries(CLOVER_DAY_TO_OPEN_HOURS_KEY)) {
    const dayVal = chosen?.[dayName];
    const periods = Array.isArray(dayVal)
      ? dayVal
      : Array.isArray(dayVal?.elements)
        ? dayVal.elements
        : [];

    if (periods.length > 1) splitHoursDays.push(dayKey);

    const windows = [];
    for (const p of periods) {
      if (!p || typeof p !== 'object') continue;
      const startRaw =
        p.startTime ?? p.start ?? p.openTime ?? p.open ?? p.from ?? p.beginTime ?? null;
      const endRaw =
        p.endTime ?? p.end ?? p.closeTime ?? p.close ?? p.to ?? p.finishTime ?? null;
      const startMin = cloverTimeToMinutes(startRaw);
      const endMin = cloverTimeToMinutes(endRaw);
      if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) continue;
      windows.push({ startMin, endMin });
    }

    const best = pickBestWindow(windows);
    if (!best) continue;

    const open = minutesToHHMM(best.startMin);
    const close = minutesToHHMM(best.endMin);
    if (!open || !close) continue;

    openHours[dayKey] = { open, close };
  }

  const validDayCount = Object.keys(openHours).length;
  if (validDayCount === 0) {
    return {
      open_hours: null,
      open_hours_meta: { source: 'clover', days_seen: 0 },
    };
  }

  // Closed days are represented by omission from the open_hours map.
  const missingDays = allDays.filter((dayKey) => !openHours[dayKey]);

  return {
    open_hours: openHours,
    open_hours_meta: {
      source: 'clover',
      days_seen: validDayCount,
      days_covered: 7,
      coverage_complete: true,
      opening_hours_id: chosen?.id ? String(chosen.id) : null,
      opening_hours_name: chosen?.name ? String(chosen.name) : null,
      has_split_hours: splitHoursDays.length > 0,
      split_hours_days: splitHoursDays,
      missing_days: missingDays,
    },
  };
}

async function fetchAllElements(restaurantId, path, options = {}) {
  const { limit = 1000, requireActiveProvider = true } = options || {};
  const out = [];
  let offset = 0;

  function parseRetryAfterMs(value) {
    if (!value) return null;
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return Number(raw) * 1000;
    const dt = new Date(raw);
    const ms = dt.getTime() - Date.now();
    return Number.isFinite(ms) ? Math.max(ms, 0) : null;
  }

  while (true) {
    const url = new URL(path, 'https://example.invalid');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    const requestPath = `${url.pathname}${url.search}`;

    let resp = null;
    let data = null;
    let lastDetails = 'unknown';

    // Clover will occasionally rate-limit expensive expand queries. Respect Retry-After when present.
    for (let attempt = 1; attempt <= 10; attempt++) {
      resp = await cloverPlatformFetch(restaurantId, requestPath, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }, { requireActiveProvider });

      // Some Clover 429 responses are not JSON.
      data = await resp.json().catch(() => null);

      if (resp.ok) break;

      const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(data);
      lastDetails = details;

      const isRetryable = resp.status === 429 || resp.status >= 500;
      if (!isRetryable || attempt === 10) {
        throw new Error(`Clover fetch failed (${resp.status}) for ${requestPath}: ${details}`);
      }

      let waitMs = 250 * Math.pow(2, attempt - 1); // 250,500,1000,... (capped below)
      const retryAfter = resp.headers?.get?.('retry-after') || resp.headers?.get?.('Retry-After') || null;
      const retryAfterMs = parseRetryAfterMs(retryAfter);
      if (retryAfterMs != null) waitMs = retryAfterMs;

      // Cap wait to keep total sync time bounded; add small jitter to avoid thundering herd.
      waitMs = Math.min(Math.max(waitMs, 250), retryAfterMs != null ? 120_000 : 30_000);
      waitMs = Math.floor(waitMs * (0.9 + Math.random() * 0.2));

      logger.warn('Clover rate-limited; backing off', {
        restaurantId,
        path: url.pathname,
        status: resp.status,
        offset,
        limit,
        attempt,
        waitMs,
        retryAfter,
      });

      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    const elements = Array.isArray(data?.elements) ? data.elements : [];
    out.push(...elements);

    if (elements.length < limit) break;
    offset += limit;

    // Small delay between pages to reduce chance of 429 bursts.
    await new Promise((resolve) => setTimeout(resolve, 75));
  }

  return out;
}

async function fetchJsonWithRetry(restaurantId, requestPath, options = {}) {
  const { requireActiveProvider = true } = options || {};
  function parseRetryAfterMs(value) {
    if (!value) return null;
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return Number(raw) * 1000;
    const dt = new Date(raw);
    const ms = dt.getTime() - Date.now();
    return Number.isFinite(ms) ? Math.max(ms, 0) : null;
  }

  let resp = null;
  let data = null;
  let lastDetails = 'unknown';

  for (let attempt = 1; attempt <= 10; attempt++) {
    resp = await cloverPlatformFetch(restaurantId, requestPath, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }, { requireActiveProvider });

    data = await resp.json().catch(() => null);
    if (resp.ok) return data;

    const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(data);
    lastDetails = details;

    const isRetryable = resp.status === 429 || resp.status >= 500;
    if (!isRetryable || attempt === 10) {
      throw new Error(`Clover fetch failed (${resp.status}) for ${requestPath}: ${details}`);
    }

    let waitMs = 250 * Math.pow(2, attempt - 1);
    const retryAfter = resp.headers?.get?.('retry-after') || resp.headers?.get?.('Retry-After') || null;
    const retryAfterMs = parseRetryAfterMs(retryAfter);
    if (retryAfterMs != null) waitMs = retryAfterMs;

    waitMs = Math.min(Math.max(waitMs, 250), retryAfterMs != null ? 120_000 : 30_000);
    waitMs = Math.floor(waitMs * (0.9 + Math.random() * 0.2));

    logger.warn('Clover rate-limited; backing off', {
      restaurantId,
      path: requestPath,
      status: resp.status,
      attempt,
      waitMs,
      retryAfter,
      lastDetails,
    });

    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  throw new Error(`Clover fetch failed (unknown) for ${requestPath}: ${lastDetails}`);
}

export function buildCloverMenuFromApi({
  categories = [],
  items = [],
  modifierGroups = [],
} = {}) {
  // Clover's `itemStock.quantity` is only meaningful when inventory tracking is enabled/configured.
  // In practice (especially in sandbox), Clover can return `quantity=0` for all items even when
  // they are "in stock" in the dashboard. To avoid marking entire menus as unavailable, only
  // use stock quantities as an out-of-stock signal if we see at least one positive quantity.
  const stockQuantities = items
    .map((it) => {
      const raw = it?.itemStock?.quantity;
      if (raw == null) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    })
    .filter((n) => n != null);
  const useStockQuantity = stockQuantities.some((q) => q > 0);

  // Clover's `available` flag is not consistently populated across merchants/environments.
  // Avoid marking the entire menu out-of-stock when all items report `available=false`.
  const availabilityFlags = items
    .map((it) => it?.available)
    .filter((v) => typeof v === 'boolean');
  const useAvailableFlag = availabilityFlags.some((v) => v === true);

  const categoriesById = new Map();
  for (const c of categories) {
    if (!c?.id) continue;
    categoriesById.set(String(c.id), normalizeName(c.name) || 'Uncategorized');
  }

  const modifierGroupsById = new Map();
  for (const g of modifierGroups) {
    if (!g?.id) continue;
    const mods = Array.isArray(g?.modifiers?.elements) ? g.modifiers.elements : [];
    modifierGroupsById.set(String(g.id), {
      id: String(g.id),
      name: normalizeName(g.name) || 'Modifiers',
      minRequired: typeof g.minRequired === 'number' ? g.minRequired : Number(g.minRequired || 0),
      maxAllowed: typeof g.maxAllowed === 'number' ? g.maxAllowed : Number(g.maxAllowed || 0),
      modifiers: mods.map((m) => ({
        id: m?.id ? String(m.id) : null,
        name: normalizeName(m?.name),
        price_cents: typeof m?.price === 'number' ? m.price : Number(m?.price || 0),
      })).filter((m) => m.id && m.name),
    });
  }

  const categoriesOutByName = new Map();
  let totalItems = 0;

  for (const item of items) {
    if (!item?.id) continue;

    const itemName = normalizeName(item.name);
    if (!itemName) continue;

    const categoryId = Array.isArray(item?.categories?.elements) && item.categories.elements[0]?.id
      ? String(item.categories.elements[0].id)
      : null;
    const categoryName = categoriesById.get(categoryId) || 'Uncategorized';

    const priceCents = typeof item.price === 'number' ? item.price : Number(item.price || 0);

    const groups = Array.isArray(item?.modifierGroups?.elements) ? item.modifierGroups.elements : [];
    const modifierGroupsOut = [];
    for (const g of groups) {
      const groupId = g?.id ? String(g.id) : null;
      if (!groupId) continue;
      const meta = modifierGroupsById.get(groupId);
      if (!meta || !Array.isArray(meta.modifiers) || meta.modifiers.length === 0) continue;

      const minSel = Number.isFinite(meta.minRequired) ? meta.minRequired : 0;
      const maxSelRaw = Number.isFinite(meta.maxAllowed) ? meta.maxAllowed : 0;
      const maxSel = maxSelRaw > 0 ? maxSelRaw : meta.modifiers.length;

      modifierGroupsOut.push({
        name: meta.name,
        required: minSel > 0,
        min_selections: minSel,
        max_selections: maxSel,
        clover_modifier_group_id: meta.id,
        options: meta.modifiers.map((m) => ({
          name: m.name,
          price_cents: m.price_cents,
          clover_modifier_id: m.id,
        })),
      });
    }

    const stockQtyRaw = item?.itemStock?.quantity;
    const stockQty = stockQtyRaw == null ? null : Number(stockQtyRaw);
    const available = item?.available;
    const outOfStock =
      (useAvailableFlag && available === false) ||
      item?.hidden === true ||
      (useStockQuantity && Number.isFinite(stockQty) ? stockQty <= 0 : false);

    const menuItem = {
      name: itemName,
      description: item.description ? normalizeName(item.description) : null,
      price: formatPriceFromCents(priceCents),
      price_cents: priceCents,
      image_url: null,
      category: categoryName,
      out_of_stock: Boolean(outOfStock),
      clover_item_id: String(item.id),
      modifiers: modifierGroupsOut,
    };

    if (!categoriesOutByName.has(categoryName)) {
      categoriesOutByName.set(categoryName, { name: categoryName, items: [] });
    }
    categoriesOutByName.get(categoryName).items.push(menuItem);
    totalItems += 1;
  }

  const categoriesOut = Array.from(categoriesOutByName.values())
    .map((cat) => ({
      name: cat.name,
      items: cat.items.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    categories: categoriesOut,
    total_items: totalItems,
    total_categories: categoriesOut.length,
  };
}

export async function syncCloverMenu(restaurantId, options = {}) {
  if (!restaurantId) throw new Error('restaurantId required');

  // Fetch via merchant id from config (source of truth).
  const { getCloverAuthContext } = await import('./clover-client.js');
  const { merchantId } = await getCloverAuthContext(restaurantId, options);

  // Fetch sequentially to reduce rate-limit pressure (Clover can 429 expensive expand queries).
  const categoriesEl = await fetchAllElements(restaurantId, `/v3/merchants/${encodeURIComponent(merchantId)}/categories`, options);
  const modifierGroupsEl = await fetchAllElements(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/modifier_groups?expand=modifiers`,
    options,
  );
  const itemsEl = await fetchAllElements(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/items?expand=categories,modifierGroups,itemStock`,
    options,
  );

  const menuData = buildCloverMenuFromApi({
    categories: categoriesEl,
    items: itemsEl,
    modifierGroups: modifierGroupsEl,
  });

  // Best-effort: Clover opening hours sync (does not fail menu sync).
  let openHoursPayload = { open_hours: null, open_hours_meta: null };
  try {
    const openingHours = await fetchJsonWithRetry(
      restaurantId,
      `/v3/merchants/${encodeURIComponent(merchantId)}/opening_hours`,
      options,
    );
    openHoursPayload = cloverOpeningHoursToOpenHours(openingHours?.elements || openingHours);

    if (openHoursPayload?.open_hours_meta && typeof openHoursPayload.open_hours_meta === 'object') {
      openHoursPayload.open_hours_meta.merchant_id = String(merchantId);
    }
  } catch (err) {
    logger.warn('Clover opening hours fetch failed; skipping hours sync', {
      restaurantId,
      merchantId,
      error: String(err?.message || err || 'unknown'),
    });
    openHoursPayload = { open_hours: null, open_hours_meta: null };
  }

  return {
    menu_data: menuData,
    open_hours: openHoursPayload.open_hours,
    open_hours_meta: openHoursPayload.open_hours_meta,
  };
}

export const __cloverMenuTest = {
  buildCloverMenuFromApi,
  cloverOpeningHoursToOpenHours,
};

export default {
  syncCloverMenu,
};

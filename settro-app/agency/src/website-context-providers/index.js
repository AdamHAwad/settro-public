import { query } from '../db.js';

function safeStr(value) {
  const out = String(value || '').trim();
  return out || null;
}

function getMenuItemNames(menuData, limit = 8) {
  const categories = Array.isArray(menuData?.categories) ? menuData.categories : [];
  const names = [];
  for (const category of categories) {
    const items = Array.isArray(category?.items) ? category.items : [];
    for (const item of items) {
      const name = safeStr(item?.name);
      if (!name) continue;
      names.push(name);
      if (names.length >= limit) return names;
    }
  }
  return names;
}

function summarizeHours(openHours) {
  if (!openHours || typeof openHours !== 'object') return null;
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const populated = days.filter((day) => openHours[day]?.open && openHours[day]?.close);
  if (!populated.length) return null;
  return `${populated.length} day schedule`;
}

function buildBaseContext(restaurant, provider, highlights = []) {
  return {
    provider,
    highlights,
    hoursSummary: summarizeHours(restaurant.open_hours),
    orderingSignals: [String(restaurant.ordering_site_type || provider || 'default')],
    contactSignals: [safeStr(restaurant.rep_phone), safeStr(restaurant.rep_email)].filter(Boolean),
  };
}

class DefaultProvider {
  async getWebsiteContext(restaurant) {
    return buildBaseContext(restaurant, 'default', []);
  }
}

class MenuCacheProvider {
  constructor(providerName) {
    this.providerName = providerName;
  }

  async getWebsiteContext(restaurant) {
    const cache = await query(
      `SELECT menu_data
         FROM restaurant_menu_cache
        WHERE restaurant_id = $1
          AND pos_type = $2
        LIMIT 1`,
      [restaurant.id, this.providerName],
    );

    const menuData = cache.rows?.[0]?.menu_data || null;
    const highlights = getMenuItemNames(menuData, 8);
    return buildBaseContext(restaurant, this.providerName, highlights);
  }
}

const DEFAULT_PROVIDER = new DefaultProvider();
const PROVIDERS = {
  default: DEFAULT_PROVIDER,
  square: new MenuCacheProvider('square'),
  clover: new MenuCacheProvider('clover'),
};

const DEPRECATED_PROVIDER_ALIASES = new Set(['toast', 'toasttab']);

export function assertSupportedWebsiteProvider(providerName) {
  const normalized = String(providerName || '').toLowerCase().trim();
  if (DEPRECATED_PROVIDER_ALIASES.has(normalized)) {
    throw new Error(`Unsupported deprecated website provider: ${normalized}`);
  }
}

export async function getWebsiteContext(restaurant) {
  const providerName = String(restaurant?.ordering_site_type || 'default').toLowerCase().trim() || 'default';
  assertSupportedWebsiteProvider(providerName);
  const provider = PROVIDERS[providerName] || DEFAULT_PROVIDER;
  return provider.getWebsiteContext(restaurant);
}

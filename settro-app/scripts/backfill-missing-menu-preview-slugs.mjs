import { createClient } from "@supabase/supabase-js";
import { ensureRestaurantWebsiteSlug } from "../web/src/lib/restaurant-website-slug.mjs";

function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required"
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("apikey", serviceRoleKey);
        headers.set("Authorization", `Bearer ${serviceRoleKey}`);
        return fetch(input, {
          ...init,
          cache: "no-store",
          headers,
        });
      },
    },
  });
}

async function loadCandidateRestaurants(admin) {
  const { data: restaurants, error: restaurantError } = await admin
    .from("restaurants")
    .select("id, name, dba_name, legal_business_name, ordering_site_type, website_slug, updated_at")
    .in("ordering_site_type", ["square", "clover"])
    .is("website_slug", null)
    .order("updated_at", { ascending: false });

  if (restaurantError) {
    throw restaurantError;
  }

  const { data: menuCaches, error: menuCacheError } = await admin
    .from("restaurant_menu_cache")
    .select("restaurant_id, pos_type, scrape_status, item_count")
    .in("pos_type", ["square", "clover"])
    .in("scrape_status", ["completed", "pending", "in_progress"]);

  if (menuCacheError) {
    throw menuCacheError;
  }

  const eligibleRestaurantIds = new Set(
    (menuCaches || [])
      .filter((row) => row.restaurant_id && row.pos_type)
      .map((row) => `${row.restaurant_id}:${row.pos_type}`)
  );

  return (restaurants || []).filter((restaurant) =>
    eligibleRestaurantIds.has(`${restaurant.id}:${restaurant.ordering_site_type}`)
  );
}

async function main() {
  const apply = process.argv.includes("--apply");
  const admin = createAdminClient();
  const candidates = await loadCandidateRestaurants(admin);

  if (!apply) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          candidateCount: candidates.length,
          restaurants: candidates.map((restaurant) => ({
            id: restaurant.id,
            name: restaurant.dba_name || restaurant.legal_business_name || restaurant.name || null,
            orderingSiteType: restaurant.ordering_site_type,
            updatedAt: restaurant.updated_at,
          })),
          nextStep:
            "Re-run with --apply to persist missing hosted menu slugs using the shared helper.",
        },
        null,
        2
      )
    );
    return;
  }

  const results = [];
  for (const restaurant of candidates) {
    const ensured = await ensureRestaurantWebsiteSlug(admin, restaurant.id);
    results.push({
      id: restaurant.id,
      slug: ensured.slug,
      alreadyExists: ensured.alreadyExists,
      orderingSiteType: restaurant.ordering_site_type,
    });
  }

  console.log(
    JSON.stringify(
      {
        mode: "apply",
        updatedCount: results.length,
        restaurants: results,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        error: error?.message || "Failed to backfill missing menu preview slugs",
      },
      null,
      2
    )
  );
  process.exit(1);
});

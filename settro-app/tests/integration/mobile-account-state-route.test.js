import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();

const APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

function loadRoute(relativePath) {
  return import(pathToFileURL(path.resolve(APP_ROOT, relativePath)).href);
}

function createAdminMock(state) {
  return {
    from(table) {
      if (table === "user_restaurants") {
        const filters = {};
        return {
          select() {
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              limit() {
                return this;
              },
              async maybeSingle() {
                const membership =
                  state.memberships.find((candidate) =>
                    Object.entries(filters).every(([key, value]) => candidate[key] === value)
                  ) || null;
                return { data: membership, error: null };
              },
            };
          },
        };
      }

      if (table === "restaurants") {
        return {
          select() {
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                return {
                  async single() {
                    return {
                      data: { ...state.restaurant },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          update(payload) {
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                state.restaurant = {
                  ...state.restaurant,
                  ...payload,
                };
                return { error: null };
              },
            };
          },
        };
      }

      if (table === "website_crawl_jobs") {
        const filters = {};
        const notEqualFilters = {};
        let createdAtCutoff = null;
        return {
          select() {
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              neq(column, value) {
                notEqualFilters[column] = value;
                return this;
              },
              gte(column, value) {
                if (column === "created_at") {
                  createdAtCutoff = value;
                }
                return this;
              },
              order() {
                return this;
              },
              limit() {
                return this;
              },
              async maybeSingle() {
                const job =
                  state.websiteCrawlJobs.find((candidate) => {
                    const matchesFilters = Object.entries(filters).every(
                      ([key, value]) => candidate[key] === value
                    );
                    const matchesNotEqualFilters = Object.entries(notEqualFilters).every(
                      ([key, value]) => candidate[key] !== value
                    );
                    if (!matchesFilters) {
                      return false;
                    }
                    if (!matchesNotEqualFilters) {
                      return false;
                    }
                    if (!createdAtCutoff) {
                      return true;
                    }
                    return candidate.created_at >= createdAtCutoff;
                  }) || null;
                return { data: job, error: null };
              },
            };
          },
        };
      }

      if (table === "social_video_projects") {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              async maybeSingle() {
                return { data: null, error: null };
              },
            };
          },
        };
      }

      if (table === "social_video_generations") {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              order() {
                return this;
              },
              limit() {
                return this;
              },
              async maybeSingle() {
                return { data: null, error: null };
              },
            };
          },
        };
      }

      if (table === "restaurant_menu_cache") {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              async maybeSingle() {
                return { data: null, error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };
}

function createState() {
  const now = new Date().toISOString();
  return {
    user: {
      id: "user-1",
      email: "owner@example.com",
    },
    memberships: [
      {
        user_id: "user-1",
        restaurant_id: "restaurant-1",
        role: "owner",
      },
    ],
    restaurant: {
      id: "restaurant-1",
      name: "Asevi",
      subscription_status: "active",
      subscription_plan: "growth",
      onboarding_completed: false,
      existing_website_url: "https://asevirestaurants.com/",
      ordering_site_type: null,
      scraped_brand_data: {
        activation: {},
      },
    },
    websiteCrawlJobs: [
      {
        id: "crawl-1",
        restaurant_id: "restaurant-1",
        purpose: "activation_assets",
        status: "succeeded",
        created_at: now,
        started_at: now,
        error_code: null,
        error_message: null,
        diagnostics_json: JSON.stringify({
          progress: { phase: "persist" },
        }),
        result_json: JSON.stringify({
          brandData: {
            activation: {
              food_image_candidates: [
                "https://images.example.com/food-1.jpg",
              ],
              fallback_image_candidates: [
                "https://images.example.com/fallback-1.jpg",
              ],
              image_scan_summary: {
                provider: "crawlee_playwright_v1",
                food_candidate_count: 1,
              },
            },
          },
          food_image_candidates: [
            "https://images.example.com/food-1.jpg",
          ],
          fallback_image_candidates: [
            "https://images.example.com/fallback-1.jpg",
          ],
          image_scan_summary: {
            provider: "crawlee_playwright_v1",
            food_candidate_count: 1,
          },
        }),
      },
    ],
  };
}

test("GET /api/mobile/account-state backfills activation image candidates from the latest succeeded crawl when the restaurant row is stale", async () => {
  const state = createState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: state.user,
            },
          }),
        },
      }),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/mobile-flow-logging": {
      buildMobileFlowLogContext: () => ({}),
      logMobileFlowEvent: () => {},
      summarizeErrorForLogs: (error) =>
        error instanceof Error ? error.message : String(error || "unknown_error"),
    },
  });

  const { GET } = await loadRoute("web/src/app/api/mobile/account-state/route.ts");
  const response = await GET(new Request("http://localhost:3001/api/mobile/account-state"));
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.redirectTarget, "/onboarding");
  assert.equal(payload.onboarding.currentStep, 2);
  assert.deepEqual(payload.onboarding.activation.food_image_candidates, [
    "https://images.example.com/food-1.jpg",
  ]);
  assert.deepEqual(payload.onboarding.activation.fallback_image_candidates, [
    "https://images.example.com/fallback-1.jpg",
  ]);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      payload.onboarding.activation,
      "interior_image_candidates"
    ),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      payload.onboarding.activation,
      "default_interior_image_url"
    ),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      payload.onboarding.activation,
      "interior_selection_mode"
    ),
    false
  );
});

test("GET /api/mobile/account-state backfills activation image candidates from the latest running crawl when the restaurant row is stale", async () => {
  const state = createState();
  state.websiteCrawlJobs[0] = {
    ...state.websiteCrawlJobs[0],
    status: "running",
    result_json: JSON.stringify({
      brandData: {
        activation: {
          food_image_candidates: [
            "https://images.example.com/food-1.jpg",
            "https://images.example.com/food-2.jpg",
            "https://images.example.com/food-3.jpg",
            "https://images.example.com/food-4.jpg",
            "https://images.example.com/food-5.jpg",
            "https://images.example.com/food-6.jpg",
          ],
          fallback_image_candidates: [
            "https://images.example.com/fallback-1.jpg",
          ],
          image_scan_summary: {
            provider: "crawlee_playwright_v1",
            food_candidate_count: 6,
          },
        },
      },
      food_image_candidates: [
        "https://images.example.com/food-1.jpg",
        "https://images.example.com/food-2.jpg",
        "https://images.example.com/food-3.jpg",
        "https://images.example.com/food-4.jpg",
        "https://images.example.com/food-5.jpg",
        "https://images.example.com/food-6.jpg",
      ],
      fallback_image_candidates: [
        "https://images.example.com/fallback-1.jpg",
      ],
      image_scan_summary: {
        provider: "crawlee_playwright_v1",
        food_candidate_count: 6,
      },
    }),
  };

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: state.user,
            },
          }),
        },
      }),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/mobile-flow-logging": {
      buildMobileFlowLogContext: () => ({}),
      logMobileFlowEvent: () => {},
      summarizeErrorForLogs: (error) =>
        error instanceof Error ? error.message : String(error || "unknown_error"),
    },
  });

  const { GET } = await loadRoute("web/src/app/api/mobile/account-state/route.ts");
  const response = await GET(new Request("http://localhost:3001/api/mobile/account-state"));
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.onboarding.currentStep, 2);
  assert.equal(payload.onboarding.activation.food_image_candidates.length, 6);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      payload.onboarding.activation,
      "default_interior_image_url"
    ),
    false
  );
});

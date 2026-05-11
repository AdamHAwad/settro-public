import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

import { selectAuthorizedDemoRestaurantMembership } from "../../web/src/lib/demo-session-access.mjs";
import {
  buildMarketplaceRestaurantSeed,
  buildMarketplaceRestaurantAdoptionPatch,
  isAdoptableMarketplacePlaceholder,
} from "../../web/src/lib/clover-marketplace-review.mjs";

test("demo session picks the Clover-review-eligible restaurant instead of the first membership", () => {
  const picked = selectAuthorizedDemoRestaurantMembership(
    [
      {
        restaurant_id: "restaurant_2",
        restaurants: {
          id: "restaurant_2",
          name: "Legacy Restaurant",
          install_source: "manual_signup",
          ordering_site_type: "square",
          subscription_status: "active",
        },
      },
      {
        restaurant_id: "restaurant_1",
        restaurants: {
          id: "restaurant_1",
          name: "Clover Launch",
          install_source: "clover_marketplace",
          ordering_site_type: "clover",
          subscription_status: "trial",
          ordering_site_config: {
            clover_access_token: "token",
          },
          clover_merchant_id: "merchant_123",
        },
      },
    ],
    (restaurant) =>
      restaurant.install_source === "clover_marketplace" &&
      restaurant.ordering_site_type === "clover" &&
      restaurant.subscription_status === "trial" &&
      Boolean(restaurant.ordering_site_config?.clover_access_token) &&
      Boolean(restaurant.clover_merchant_id)
  );

  assert.deepEqual(picked, {
    restaurantId: "restaurant_1",
    restaurantName: "Clover Launch",
  });
});

test("marketplace restaurant seed omits timezone so the database default can apply until Clover merchant data arrives", () => {
  const seed = buildMarketplaceRestaurantSeed("merchant_654321");

  assert.equal(seed.name, "Clover Merchant 654321");
  assert.equal("timezone" in seed, false);
  assert.equal(seed.install_source, "clover_marketplace");
  assert.equal(seed.subscription_plan, "minimal");
  assert.equal(seed.subscription_status, "trial");
});

test("placeholder restaurant created by the generic signup flow can be adopted into Clover marketplace", () => {
  assert.equal(
    isAdoptableMarketplacePlaceholder({
      install_source: null,
      clover_merchant_id: null,
      ordering_site_type: "square",
      ordering_site_config: {},
      onboarding_completed: false,
      subscription_status: "pending",
    }),
    true
  );

  assert.equal(
    isAdoptableMarketplacePlaceholder({
      install_source: "manual_signup",
      clover_merchant_id: null,
      ordering_site_type: "square",
      ordering_site_config: {},
      onboarding_completed: false,
      subscription_status: "pending",
    }),
    false
  );
});

test("adoption patch upgrades a generic signup placeholder into a Clover marketplace trial", () => {
  const now = new Date("2026-03-19T12:00:00.000Z");
  const patch = buildMarketplaceRestaurantAdoptionPatch(
    {
      name: "Chungus Diner",
      timezone: "America/New_York",
      install_source: null,
      clover_merchant_id: null,
      ordering_site_type: "square",
      ordering_site_config: {},
      onboarding_completed: false,
      subscription_status: "pending",
    },
    "merchant_123456",
    now
  );

  assert.equal("timezone" in patch, false);
  assert.equal(patch.ordering_site_type, "clover");
  assert.deepEqual(patch.ordering_site_config, {
    clover_merchant_id: "merchant_123456",
  });
  assert.equal(patch.install_source, "clover_marketplace");
  assert.equal(patch.clover_merchant_id, "merchant_123456");
  assert.equal(patch.onboarding_completed, true);
  assert.equal(patch.onboarding_step, 8);
  assert.equal(patch.subscription_plan, "minimal");
  assert.equal(patch.subscription_status, "trial");
  assert.equal(patch.ai_ordering_enabled, true);
  assert.equal(patch.trial_ends_at, "2027-03-19T12:00:00.000Z");
});

test("demo backend only accepts seeded demo contacts", async () => {
  const route = await fs.readFile("src/routes/demo.js", "utf8");

  assert.ok(route.includes("Demo endpoint unavailable"));
  assert.ok(route.includes("AND is_demo = TRUE"));
  assert.ok(route.includes("demoConversation.id"));
});

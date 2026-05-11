import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const helperModuleUrl = new URL(
  "../../web/src/lib/clover-launch-routing.mjs",
  import.meta.url
);

test("signed Clover POS-connect state keeps normal onboarding on the existing restaurant", async () => {
  const { resolveExistingCloverLaunchTarget } = await import(
    helperModuleUrl.href
  );

  const result = resolveExistingCloverLaunchTarget({
    parsedState: {
      restaurantId: "restaurant_existing",
      provider: "clover",
      flow: "onboarding",
      returnTo: "/onboarding?step=5",
    },
    memberships: [
      {
        role: "owner",
        restaurant: {
          id: "restaurant_existing",
          install_source: "manual_signup",
          onboarding_completed: false,
        },
      },
      {
        role: "owner",
        restaurant: {
          id: "restaurant_review",
          install_source: "clover_marketplace",
          onboarding_completed: true,
        },
      },
    ],
    linkedRestaurantId: null,
  });

  assert.equal(result.mode, "use_existing_restaurant");
  assert.equal(result.source, "signed_state");
  assert.equal(result.restaurantId, "restaurant_existing");
  assert.equal(result.flow, "onboarding");
  assert.equal(result.returnTo, "/onboarding?step=5");
});

test("single non-marketplace restaurant becomes the fallback Clover continuation target", async () => {
  const { resolveExistingCloverLaunchTarget } = await import(
    helperModuleUrl.href
  );

  const result = resolveExistingCloverLaunchTarget({
    parsedState: null,
    memberships: [
      {
        role: "owner",
        restaurant: {
          id: "restaurant_existing",
          install_source: "manual_signup",
          onboarding_completed: false,
        },
      },
    ],
    linkedRestaurantId: null,
  });

  assert.equal(result.mode, "use_existing_restaurant");
  assert.equal(result.source, "single_existing_restaurant");
  assert.equal(result.restaurantId, "restaurant_existing");
  assert.equal(result.flow, "onboarding");
  assert.equal(result.returnTo, "/onboarding?step=5");
});

test("multiple non-marketplace restaurants block unsafe automatic Clover continuation", async () => {
  const { resolveExistingCloverLaunchTarget } = await import(
    helperModuleUrl.href
  );

  const result = resolveExistingCloverLaunchTarget({
    parsedState: null,
    memberships: [
      {
        role: "owner",
        restaurant: {
          id: "restaurant_one",
          install_source: "manual_signup",
          onboarding_completed: true,
        },
      },
      {
        role: "owner",
        restaurant: {
          id: "restaurant_two",
          install_source: "manual_signup",
          onboarding_completed: false,
        },
      },
    ],
    linkedRestaurantId: null,
  });

  assert.equal(result.mode, "blocked_existing_user");
  assert.equal(result.reason, "ambiguous_existing_restaurants");
});

test("conflicting Clover merchant linkage is surfaced before any reconnect can continue", async () => {
  const { resolveExistingCloverLaunchTarget } = await import(
    helperModuleUrl.href
  );

  const result = resolveExistingCloverLaunchTarget({
    parsedState: {
      restaurantId: "restaurant_existing",
      provider: "clover",
      flow: "onboarding",
      returnTo: "/onboarding?step=5",
    },
    memberships: [
      {
        role: "owner",
        restaurant: {
          id: "restaurant_existing",
          install_source: "manual_signup",
          onboarding_completed: false,
        },
      },
    ],
    linkedRestaurantId: "restaurant_other",
  });

  assert.equal(result.mode, "conflict");
  assert.equal(result.restaurantId, "restaurant_existing");
  assert.equal(result.linkedRestaurantId, "restaurant_other");
  assert.equal(result.flow, "onboarding");
});

test("launch page and callback wire the existing-user continuation helper and conflict guard", async () => {
  const [pageSource, callbackSource] = await Promise.all([
    fs.readFile("web/src/app/clover/launch/page.tsx", "utf8"),
    fs.readFile("web/src/app/api/clover/callback/route.ts", "utf8"),
  ]);

  assert.ok(pageSource.includes("resolveExistingCloverLaunchTarget"));
  assert.ok(pageSource.includes("loadUserRestaurantMemberships"));
  assert.ok(callbackSource.includes("findRestaurantByCloverMerchantId"));
  assert.ok(callbackSource.includes("callback_conflict_linked_elsewhere"));
});

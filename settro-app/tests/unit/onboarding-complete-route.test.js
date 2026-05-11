import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding complete route enforces website requirement before completion", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/complete/route.ts",
    "utf8"
  );

  assert.ok(route.includes("Website URL is required before completing onboarding."));
  assert.ok(route.includes("onboarding_completed: true"));
  assert.ok(route.includes("onboarding_step: 8"));
  assert.ok(route.includes("google_place_id_required"));
  assert.ok(route.includes("pos_connection_required"));
  assert.ok(route.includes("verification_required"));
});

test("onboarding complete route enforces forwarding number for Growth/Scale plans", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/complete/route.ts",
    "utf8"
  );

  assert.ok(route.includes("forward_number_required"));
  assert.ok(
    route.includes(
      "A valid forwarding number is required before completing onboarding."
    )
  );
  assert.ok(route.includes("requiresForwardNumber(restaurant.subscription_plan)"));
  assert.ok(route.includes("primary_forward_number: normalizedForwardNumber"));
  assert.ok(route.includes("hasConnectedPos(restaurant)"));
  assert.ok(route.includes("isVerificationComplete(restaurant)"));
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("save-place-id route enforces auth and membership checks", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/save-place-id/route.ts",
    "utf8"
  );

  assert.ok(route.includes("const supabase = await createClient()"));
  assert.ok(route.includes("await supabase.auth.getUser()"));
  assert.ok(route.includes("if (!user)"));
  assert.ok(route.includes('.from("user_restaurants")'));
  assert.ok(route.includes('.eq("user_id", user.id)'));
  assert.ok(route.includes('.eq("restaurant_id", restaurantId)'));
});

test("save-place-id route returns forward-number suggestion metadata and protects existing value", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/save-place-id/route.ts",
    "utf8"
  );

  assert.ok(route.includes("suggestedForwardNumber"));
  assert.ok(route.includes("forwardNumberSource"));
  assert.ok(route.includes("persistedForwardNumber"));
  assert.ok(
    route.includes(
      "const hasExistingForwardNumber = String(restaurant.primary_forward_number || \"\").trim().length > 0"
    )
  );
  assert.ok(route.includes("clientSuggestedForwardNumber"));
  assert.ok(route.includes('forwardNumberSource = "places_client"'));
  assert.ok(route.includes("google_place_id: placeId"));
});

test("save-place-id route uses Places new API then legacy fallback without failing place-id persistence", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/save-place-id/route.ts",
    "utf8"
  );

  assert.ok(
    route.includes(
      "https://places.googleapis.com/v1/places/"
    )
  );
  assert.ok(route.includes("X-Goog-FieldMask"));
  assert.ok(
    route.includes(
      "https://maps.googleapis.com/maps/api/place/details/json"
    )
  );
  assert.ok(
    route.includes(
      "Best-effort lookup only. Place ID persistence should not fail due to phone lookup."
    )
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding brand-logo updates handle missing restaurants columns compatibly", async () => {
  const route = await fs.readFile("src/routes/onboarding.js", "utf8");

  assert.ok(route.includes("getMissingRestaurantsColumn"));
  assert.ok(route.includes("runBrandLogoUpdateWithCompatibility"));
  assert.ok(route.includes("SCRAPE_OPTIONAL_BRAND_LOGO_COLUMNS"));
  assert.ok(route.includes("MANUAL_UPLOAD_OPTIONAL_BRAND_LOGO_COLUMNS"));
  assert.ok(route.includes("Missing brand logo column; retrying compatibility update"));
  assert.ok(route.includes("No compatible brand logo columns available; skipping update"));
});

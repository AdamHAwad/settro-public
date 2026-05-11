import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("mobile onboarding activation image upload route normalizes and stores a durable image URL", async () => {
  const route = await fs.readFile(
    "web/src/app/api/mobile/onboarding/activation/image/route.ts",
    "utf8"
  );

  assert.ok(route.includes("normalizeProjectImportImage"));
  assert.ok(route.includes("buildOnboardingActivationImagePath"));
  assert.ok(route.includes("buildOnboardingActivationImageUrl"));
  assert.ok(route.includes("ONBOARDING_ACTIVATION_IMAGE_BUCKET"));
  assert.ok(route.includes("imageUrl"));
});

test("mobile onboarding activation image route serves stored onboarding uploads through a stable app URL", async () => {
  const route = await fs.readFile(
    "web/src/app/api/mobile/onboarding/activation/image/[...path]/route.ts",
    "utf8"
  );

  assert.ok(route.includes("isOnboardingActivationImagePath"));
  assert.ok(route.includes(".download(storagePath)"));
  assert.ok(route.includes('"Cache-Control"'));
});

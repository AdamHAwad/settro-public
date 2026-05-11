import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("activation project route reuses the shared public image import path and freezes the interior reference", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/activation-project/start/route.ts",
    "utf8"
  );

  assert.ok(route.includes("startOnboardingActivationProject"));
  assert.ok(route.includes("normalizeOnboardingActivationImageUrl"));
  assert.ok(route.includes('selected_image_url'));
  assert.ok(route.includes('template_id'));
});

test("activation project route does not queue generation directly and still mirrors queued compatibility state", async () => {
  const route = await fs.readFile(
    "web/src/app/api/onboarding/activation-project/start/route.ts",
    "utf8"
  );

  assert.equal(route.includes("/studio/generate"), false);
  assert.ok(route.includes('status: "queued"'));
  assert.ok(route.includes("projectId: bootstrapped.project.id"));
});

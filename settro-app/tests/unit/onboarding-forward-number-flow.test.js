import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("step 1 onboarding includes restaurant phone field with inline correction flow", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("Restaurant Phone Number"));
  assert.ok(source.includes("Is this right?"));
  assert.ok(source.includes("Yes"));
  assert.ok(source.includes("Update the number directly in the field above if it needs to be corrected."));
  assert.ok(!source.includes(">{forwardNumberEditing ? \"Done\" : \"Edit\"}<"));
  assert.ok(source.includes("onboarding-forward-number"));
});

test("step 1 onboarding requires valid forwarding number for Growth/Scale before continue", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("planRequiresForwardNumber(subscriptionPlan)"));
  assert.ok(
    source.includes(
      "Forwarding number is required for Growth/Scale onboarding."
    )
  );
  assert.ok(source.includes("normalizeUsForwardNumber(forwardNumberValue)"));
});

test("step 1 onboarding persists forwarding-number edits via critical autosave", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );
  const onboardingPage = await fs.readFile(
    "web/src/app/(auth)/onboarding/page.tsx",
    "utf8"
  );

  assert.ok(source.includes("onSaveCritical"));
  assert.ok(source.includes("onBlur={() => {"));
  assert.ok(source.includes("await onSaveCritical({ primary_forward_number: normalized })"));
  assert.ok(onboardingPage.includes("onSaveCritical={async (updates) => {"));
  assert.ok(onboardingPage.includes("await saveData(updates);"));
});

test("google place picker can fallback to client place details phone lookup", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/GooglePlaceIdPicker.tsx",
    "utf8"
  );

  assert.ok(source.includes("fetchClientSuggestedForwardNumber"));
  assert.ok(source.includes("getDetails"));
  assert.ok(source.includes("formatted_phone_number"));
  assert.ok(source.includes("international_phone_number"));
  assert.ok(source.includes("clientSuggestedForwardNumber"));
});

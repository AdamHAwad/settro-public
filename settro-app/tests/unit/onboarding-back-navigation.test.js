import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding step 5 wires a Back action to step 4 and later steps keep Back wiring", async () => {
  const source = await fs.readFile(
    "web/src/app/(auth)/onboarding/page.tsx",
    "utf8"
  );

  assert.ok(source.includes("{step === 5 && restaurantId ? ("));
  assert.ok(source.includes("<NewStep1Operations"));
  assert.ok(source.includes("onBack={() => {"));
  assert.ok(source.includes("setStep(4);"));
  assert.ok(source.includes("syncUrlToStep(4);"));
  assert.ok(source.includes("setStep(5);"));
  assert.ok(source.includes("setStep(6);"));
  assert.ok(source.includes("setStep(7);"));
});

test("step 5 onboarding component supports the same Back button affordance as later onboarding steps", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("onBack?: () => void;"));
  assert.ok(source.includes("onBack,"));
  assert.ok(source.includes('className="flex gap-3"'));
  assert.ok(source.includes("onClick={() => onBack?.()}"));
  assert.ok(source.includes(">Back<"));
});

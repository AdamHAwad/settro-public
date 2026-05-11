import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("web onboarding activation gallery keeps onboarding choices capped to the first six images", async () => {
  const content = await readFile(
    "web/src/components/onboarding/ActivationImageSelectionStep.tsx",
    "utf8"
  );

  assert.ok(
    content.includes(".slice(0, 6)"),
    "The onboarding gallery should keep Step 2 focused on the first six website candidates."
  );
});

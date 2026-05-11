import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("web onboarding step 1 opts into the six-image early unlock threshold", async () => {
  const content = await readFile(
    "web/src/components/onboarding/ActivationWebsiteStep.tsx",
    "utf8"
  );

  assert.ok(
    content.includes("minimumFoodCandidateCount: 6"),
    "ActivationWebsiteStep should unlock Step 2 once the first six verified food images are ready."
  );
  assert.equal(
    content.includes('payload?.status !== "succeeded"'),
    false,
    "ActivationWebsiteStep should no longer require full crawl success before advancing."
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("web onboarding step 3 reuses the Studio agent workspace instead of the legacy activation-video queue flow", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/ActivationVideoStep.tsx",
    "utf8"
  );

  assert.ok(
    source.includes("AgentWorkspace"),
    "Expected onboarding Step 3 to render the existing Studio agent workspace."
  );
  assert.ok(
    source.includes("Canvas"),
    "Expected onboarding Step 3 to reuse the Studio preview canvas layout."
  );
  assert.ok(
    source.includes("/api/onboarding/activation-project/start"),
    "Expected onboarding Step 3 to bootstrap through the shared activation-project route."
  );
  assert.ok(
    source.includes("/agent/message"),
    "Expected onboarding Step 3 to reuse the existing Studio agent message handler."
  );
  assert.ok(
    source.includes("/agent/generate"),
    "Expected onboarding Step 3 to reuse the existing Studio generate handler."
  );
  assert.equal(
    source.includes("/api/onboarding/activation-video/start"),
    false,
    "Onboarding Step 3 should stop queueing through the legacy activation-video start route."
  );
  assert.equal(
    source.includes("FAKE_TRANSCRIPT"),
    false,
    "Onboarding Step 3 should remove the fake transcript placeholder flow."
  );
});

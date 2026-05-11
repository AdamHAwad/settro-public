import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding step 1 continues after logo scan attempt without hard logo block", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("!skipLogoScanOnContinue && !logoReady"));
  assert.ok(source.includes("await handleScanLogo();"));
  assert.ok(source.includes("onNext();"));
  assert.equal(
    source.includes("A logo is required. Scan again or upload your logo manually."),
    false
  );
});

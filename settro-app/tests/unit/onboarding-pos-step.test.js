import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding POS step uses connected state instead of selection-only progression", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("getConnectedPosProvider(data)"));
  assert.ok(source.includes("Connect Square or Clover before continuing."));
  assert.ok(source.includes("Connected"));
  assert.equal(source.includes("Select"), false);
});

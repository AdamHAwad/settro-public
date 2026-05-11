import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("signed-out Clover marketplace launches use a dedicated auth bridge instead of hardcoding sign-in", async () => {
  const page = await fs.readFile("web/src/app/clover/launch/page.tsx", "utf8");

  assert.ok(page.includes("buildCloverAuthGateUrl"));
  assert.match(
    page,
    /buildCloverAuthGateUrl\(launchPath(?:,\s*traceId)?\)/
  );
  assert.ok(!page.includes('mode: "signin"'));
});

test("Clover auth bridge offers both sign-up and sign-in entry points with preserved launch state", async () => {
  const page = await fs.readFile("web/src/app/clover/auth/page.tsx", "utf8");

  assert.match(
    page,
    /buildCloverAuthStartUrl\("signup", cloverLaunchPath(?:,\s*traceId)?\)/
  );
  assert.match(
    page,
    /buildCloverAuthStartUrl\("signin", cloverLaunchPath(?:,\s*traceId)?\)/
  );
  assert.match(
    page,
    /buildCloverBootstrapUrl\(cloverLaunchPath(?:,\s*traceId)?\)/
  );
});

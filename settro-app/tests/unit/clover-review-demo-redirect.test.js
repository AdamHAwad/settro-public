import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Clover marketplace reviewer flows default to the demo page after connect", async () => {
  const [launchPage, posConnectState, cloverCallback, demoClient] = await Promise.all([
    fs.readFile("web/src/app/clover/launch/page.tsx", "utf8"),
    fs.readFile("web/src/lib/pos-connect-state.ts", "utf8"),
    fs.readFile("web/src/app/api/clover/callback/route.ts", "utf8"),
    fs.readFile("web/src/app/(dashboard)/demo/DemoClient.tsx", "utf8"),
  ]);

  assert.ok(
    launchPage.includes('const CLOVER_REVIEW_RETURN_TO = "/demo?clover=connected";'),
    "Clover launch should keep a single review-specific return target for the demo page"
  );
  assert.ok(
    launchPage.includes('returnTo: CLOVER_REVIEW_RETURN_TO'),
    "Clover launch should build marketplace callback state that returns reviewers to /demo"
  );
  assert.ok(
    launchPage.includes('connectUrl.searchParams.set("return_to", CLOVER_REVIEW_RETURN_TO);'),
    "Clover launch should send the connect flow back to /demo for reviewers"
  );
  assert.ok(
    launchPage.includes("appendCloverReviewTrace(CLOVER_REVIEW_RETURN_TO, traceId)"),
    "Clover launch should redirect already-connected reviewers to /demo"
  );

  assert.ok(
    posConnectState.includes('normalizeRelativeReturnTo(value, "/demo?clover=connected")'),
    "marketplace launch state should normalize to /demo when no explicit returnTo is provided"
  );

  assert.ok(
    cloverCallback.includes('parsedState?.returnTo || "/demo?clover=connected"'),
    "Clover callback should fall back to /demo for marketplace launches"
  );

  assert.ok(
    demoClient.includes('Start the Clover demo by sending a greeting like'),
    "the empty demo state should instruct reviewers to start by sending a greeting"
  );
  assert.ok(
    demoClient.includes('"Hi"'),
    "the empty demo state should use Hi as the reviewer greeting example"
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("AASA file declares the Settro iOS app and Clover callback path", async () => {
  const raw = await fs.readFile(
    "web/public/.well-known/apple-app-site-association",
    "utf8"
  );
  const payload = JSON.parse(raw);

  assert.deepEqual(payload.applinks.apps, []);
  assert.equal(
    payload.applinks.details[0].appID,
    "CG7FX3AP7M.com.settro.SettroStudioMobile"
  );
  assert.deepEqual(payload.applinks.details[0].paths, [
    "/mobile/clover/oauth-response",
  ]);
});

test("Next.js serves the AASA file as application/json", async () => {
  const source = await fs.readFile("web/next.config.ts", "utf8");

  assert.ok(source.includes('source: "/.well-known/apple-app-site-association"'));
  assert.ok(source.includes('value: "application/json; charset=utf-8"'));
});

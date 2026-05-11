const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const sessionStoreSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/SessionStore.swift"
);

test("SessionStore persists a versioned native auth session in Keychain and keeps legacy token migration support", async () => {
  const source = await fs.readFile(sessionStoreSourcePath, "utf8");

  assert.match(source, /struct NativeAuthSession: Codable, Equatable/);
  assert.match(source, /let version: Int/);
  assert.match(source, /let accessToken: String/);
  assert.match(source, /let refreshToken: String/);
  assert.match(source, /let sessionId: String/);
  assert.match(source, /let accessTokenExpiresAt: Date\?/);
  assert.match(source, /func loadSession\(\) -> NativeAuthSession\?/);
  assert.match(source, /func saveSession\(_ session: NativeAuthSession\) throws/);
  assert.match(source, /func loadLegacyAccessToken\(\) -> String\?/);
  assert.match(source, /kSecAttrAccessibleWhenUnlockedThisDeviceOnly/);
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const WEB_SRC_ROOT = path.join(process.cwd(), "web", "src");
const PROVIDER_LOGO_USAGE_PATTERN = /getPosProviderLogoSrc\(/;
const EXPECTED_LOGO_FILES = [
  "web/src/app/(dashboard)/settings/SettingsClient.tsx",
  "web/src/components/onboarding/NewStep1Operations.tsx",
];
const HELPER_PATH = "web/src/lib/pos-provider-logo.ts";

async function collectFiles(rootDir) {
  const entries = await readdir(rootDir, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const absolutePath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      return collectFiles(absolutePath);
    }

    return [absolutePath];
  }));

  return files.flat();
}

describe("POS provider logo theme handling", () => {
  it("keeps every Clover and Square logo usage visible in both light and dark themes", async () => {
    const sourceFiles = await collectFiles(WEB_SRC_ROOT);
    const matchingFiles = [];
    const helperContent = await readFile(HELPER_PATH, "utf-8");

    for (const absolutePath of sourceFiles) {
      if (!/\.(?:[cm]?[jt]sx?)$/.test(absolutePath)) {
        continue;
      }

      const content = await readFile(absolutePath, "utf-8");
      const relativePath = path.relative(process.cwd(), absolutePath).replaceAll(path.sep, "/");
      if (relativePath === HELPER_PATH) {
        continue;
      }
      if (!PROVIDER_LOGO_USAGE_PATTERN.test(content)) {
        continue;
      }
      matchingFiles.push({
        relativePath,
        content,
      });
    }

    assert.deepEqual(
      matchingFiles.map((file) => file.relativePath).sort(),
      EXPECTED_LOGO_FILES,
      "Update this test when a new Clover or Square logo usage is added to the web app."
    );

    assert.match(
      helperContent,
      /brightness-0/,
      `${HELPER_PATH} should render provider logos dark on light surfaces.`
    );
    assert.match(
      helperContent,
      /dark:brightness-100/,
      `${HELPER_PATH} should restore provider logos in dark mode.`
    );

    for (const file of matchingFiles) {
      assert.match(
        file.content,
        /getPosProviderLogoSrc\(/,
        `${file.relativePath} should source provider logos through the shared helper.`
      );
      assert.match(
        file.content,
        /getPosProviderLogoClassName\(/,
        `${file.relativePath} should apply provider logo theme styling through the shared helper.`
      );
    }

    const settingsFile = matchingFiles.find((file) =>
      file.relativePath.endsWith("SettingsClient.tsx")
    );

    assert.ok(settingsFile, "Expected SettingsClient.tsx to be audited.");
    assert.doesNotMatch(
      settingsFile.content,
      /clover_white\.svg/,
      "Settings should not hardcode the white Clover asset; theme handling must happen via shared styling."
    );
  });
});

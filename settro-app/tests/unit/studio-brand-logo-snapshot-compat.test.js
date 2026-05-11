import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("studio web types no longer expose brand logo or music contract fields", async () => {
  const source = await fs.readFile("web/src/lib/studio-types.ts", "utf8");

  assert.equal(source.includes("StudioMusicConfig"), false);
  assert.equal(source.includes("StudioMusicTrack"), false);
  assert.equal(source.includes("brand_logo_url"), false);
  assert.equal(source.includes("brand_logo_status"), false);
  assert.equal(source.includes("brand_logo_path"), false);
  assert.equal(source.includes("brand_logo_source_url"), false);
  assert.equal(source.includes("brand_logo_error"), false);
  assert.equal(source.includes("music_snapshot"), false);
  assert.equal(source.includes("music_config"), false);
});

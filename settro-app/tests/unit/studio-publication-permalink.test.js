import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("studio publication permalink is stored additively in schema, service, and types", async () => {
  const [migration, service, types] = await Promise.all([
    fs.readFile(
      "supabase/migrations/20260316231500_add_platform_permalink_to_social_video_publications.sql",
      "utf8"
    ),
    fs.readFile("src/services/studio-service.js", "utf8"),
    fs.readFile("web/src/lib/studio-types.ts", "utf8"),
  ]);

  assert.ok(migration.includes("platform_permalink TEXT"));
  assert.ok(service.includes("platform_permalink: publishResult.permalink || null"));
  assert.ok(types.includes("platform_permalink?: string | null;"));
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Studio publish caption field keeps the label stacked above a full-width textarea", async () => {
  const publishPhase = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/PublishPhase.tsx",
    "utf8"
  );

  assert.ok(
    publishPhase.includes('<div className="grid gap-2">'),
    "caption field should use a grid wrapper so the label and textarea stay vertically stacked"
  );
  assert.ok(
    publishPhase.includes('className="input-field min-h-[168px] w-full resize-y"'),
    "caption textarea should explicitly fill the available width"
  );
  assert.ok(
    publishPhase.includes("/caption-suggestions"),
    "publish phase should fetch caption chips from the Studio caption suggestions route"
  );
  assert.ok(
    publishPhase.includes("caption_suggestions"),
    "publish phase should reuse cached caption chips from the project payload when available"
  );
  assert.ok(
    publishPhase.includes("quick caption ideas"),
    "publish phase should expose quick caption idea buttons instead of relying on a prefilled caption"
  );
});

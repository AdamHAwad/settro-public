import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Studio canvas preview is configured to autoplay and loop without forcing mute", async () => {
  const canvas = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/Canvas.tsx",
    "utf8"
  );

  assert.ok(canvas.includes("ReactCompareSlider"));
  assert.ok(canvas.includes("defaultPosition={50}"));
  assert.ok(canvas.includes("onlyHandleDraggable"));
  assert.ok(canvas.includes("autoPlay"));
  assert.ok(canvas.includes("loop"));
  assert.ok(canvas.includes("currentTarget.volume = 0.5"));
  assert.equal(/\n\s+muted(?:\n|\s)/.test(canvas), false);
  assert.ok(canvas.includes("Photo Before"));
  assert.ok(canvas.includes("Reel After"));
  assert.ok(canvas.includes("MoveHorizontal"));
  assert.ok(canvas.includes("font-display"));
  assert.ok(canvas.includes("text-[#E6D5C4]"));
  assert.ok(canvas.includes("feTurbulence"));
  assert.ok(canvas.includes("feDisplacementMap"));
  assert.ok(canvas.includes('dur="4.4s"'));
  assert.ok(canvas.includes("duration: isGenerating ? 2.8 : 0.3"));
  assert.ok(canvas.includes("duration: 1.85"));
  assert.ok(canvas.includes("duration: 2.2"));
  assert.ok(canvas.includes("url(#studio-magic-reveal)"));
});

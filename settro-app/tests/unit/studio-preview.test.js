import test from "node:test";
import assert from "node:assert/strict";

import { resolveStudioResponseGeneration } from "../../web/src/lib/studio-preview.mjs";

test("resolveStudioResponseGeneration keeps the project's referenced generation even when it is not the newest row", () => {
  const resolvedGeneration = resolveStudioResponseGeneration(
    {
      last_generation_id: "generation-succeeded",
    },
    [
      {
        id: "generation-failed-newer",
        status: "failed",
        source_video_path: null,
      },
      {
        id: "generation-succeeded",
        status: "succeeded",
        source_video_path: "restaurant/project/source-generation-succeeded.mp4",
      },
    ]
  );

  assert.equal(resolvedGeneration?.id, "generation-succeeded");
  assert.equal(
    resolvedGeneration?.source_video_path,
    "restaurant/project/source-generation-succeeded.mp4"
  );
});

test("resolveStudioResponseGeneration falls back to the newest generation when the project has no recorded generation id", () => {
  const resolvedGeneration = resolveStudioResponseGeneration(
    {
      last_generation_id: null,
    },
    [
      {
        id: "generation-latest",
        status: "succeeded",
        source_video_path: "restaurant/project/source-generation-latest.mp4",
      },
    ]
  );

  assert.equal(resolvedGeneration?.id, "generation-latest");
  assert.equal(
    resolvedGeneration?.source_video_path,
    "restaurant/project/source-generation-latest.mp4"
  );
});

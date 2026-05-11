import test from "node:test";
import assert from "node:assert/strict";

import {
  buildStudioProjectSubtitle,
  buildStudioProjectTitle,
} from "../../web/src/lib/studio-project-display.js";

test("buildStudioProjectTitle prefers concise dish and concept labels over raw caption copy", () => {
  const title = buildStudioProjectTitle({
    caption:
      "grilled chicken platter at Big Chungus Diner. Built to stop the scroll and drive orders.",
    creative_package: {
      image_analysis: {
        dish_type: "grilled chicken platter",
        subject_name: "grilled chicken platter with rice",
      },
      concept_summary: "Close-up hero reel built to drive direct orders.",
      shot_plan: [],
    },
    input_image_url: "https://example.com/source.jpg",
  });

  assert.equal(title, "Grilled Chicken Platter Hero");
});

test("buildStudioProjectTitle falls back to a cleaned caption lead when no image analysis exists", () => {
  const title = buildStudioProjectTitle({
    caption:
      "vertical rotating meat skewer at Big Chungus Diner. Built to stop the scroll and make people hungry.",
    creative_package: null,
    input_image_url: "https://example.com/source.jpg",
  });

  assert.equal(title, "Vertical Rotating Meat Skewer");
});

test("buildStudioProjectTitle prefers a user rename override when present", () => {
  const title = buildStudioProjectTitle({
    prompt: JSON.stringify({
      schema: "settro.studio.template.v1",
      template_id: "chef_hands_prep",
      project_title: "late night shawarma drop",
    }),
    caption:
      "vertical rotating meat skewer at Big Chungus Diner. Built to stop the scroll and make people hungry.",
    creative_package: {
      image_analysis: {
        dish_type: "vertical rotating meat skewer",
        subject_name: "shawarma spit",
      },
      concept_summary: "Close-up hero reel built to drive direct orders.",
      shot_plan: [],
    },
    input_image_url: "https://example.com/source.jpg",
  });

  assert.equal(title, "late night shawarma drop");
});

test("buildStudioProjectTitle uses stable front-facing fallbacks for empty drafts", () => {
  assert.equal(
    buildStudioProjectTitle({
      caption: "",
      creative_package: null,
      input_image_url: "https://example.com/source.jpg",
    }),
    "Draft Reel"
  );

  assert.equal(
    buildStudioProjectTitle({
      caption: "",
      creative_package: null,
      input_image_url: null,
    }),
    "New Reel"
  );
});

test("buildStudioProjectSubtitle returns a user-facing status label", () => {
  assert.equal(
    buildStudioProjectSubtitle({ status: "published" }),
    "Published"
  );
  assert.equal(buildStudioProjectSubtitle({ status: "failed" }), "Failed");
});

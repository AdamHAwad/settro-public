import test from "node:test";
import assert from "node:assert/strict";

import {
  buildStudioCaptionSuggestionContext,
  generateStudioCaptionSuggestions,
  normalizeStudioCaptionSuggestions,
  readCachedStudioCaptionSuggestions,
} from "../../web/src/lib/studio-caption-suggestions.mjs";

test("buildStudioCaptionSuggestionContext keeps only the applicable psychology models for limited-time goals", () => {
  const context = buildStudioCaptionSuggestionContext({
    project: {
      creative_package: {
        image_analysis: {
          dish_type: "hot honey chicken sandwich",
          subject_name: "hot honey chicken sandwich",
          texture_signals: ["crispy", "juicy"],
        },
        question_answers: {
          business_objective: "advertise a new limited time item",
          creative_mode: "punchy_fast",
        },
      },
    },
  });

  assert.equal(context.goalType, "limited_time");
  assert.deepEqual(context.psychologyModels, [
    "jobs_to_be_done",
    "curse_of_knowledge",
    "present_bias",
    "framing_effect",
    "paradox_of_choice",
    "scarcity_urgency",
  ]);
  assert.equal(context.dishReference, "hot honey chicken sandwich");
});

test("buildStudioCaptionSuggestionContext swaps scarcity for friction-reduction on order goals", () => {
  const context = buildStudioCaptionSuggestionContext({
    project: {
      creative_package: {
        image_analysis: {
          dish_type: "grilled chicken platter",
          subject_name: "grilled chicken platter",
          texture_signals: ["charred edges", "juicy center"],
        },
        question_answers: {
          business_objective: "push direct online orders",
          creative_mode: "asmr_texture",
        },
      },
    },
  });

  assert.equal(context.goalType, "orders");
  assert.deepEqual(context.psychologyModels, [
    "jobs_to_be_done",
    "curse_of_knowledge",
    "present_bias",
    "framing_effect",
    "paradox_of_choice",
    "status_quo_bias",
  ]);
  assert.equal(context.dishReference, "grilled chicken platter");
});

test("buildStudioCaptionSuggestionContext prefers the v2 intent summary over legacy creative_refinement text", () => {
  const context = buildStudioCaptionSuggestionContext({
    project: {
      creative_package: {
        user_intent_contract: {
          intent_summary: "Lead with a birdseye ASMR assembly, then land on a mouth-only bite payoff.",
        },
        image_analysis: {
          dish_type: "falafel pita sandwich",
          subject_name: "falafel pita sandwich",
        },
        question_answers: {
          business_objective: "highlight the falafel pita",
          creative_refinement: "old generic refinement that should not win",
        },
      },
    },
  });

  assert.match(context.creativeRefinement, /birdseye ASMR assembly/i);
  assert.doesNotMatch(
    context.creativeRefinement,
    /old generic refinement that should not win/i
  );
});

test("normalizeStudioCaptionSuggestions keeps the LLM output short, lowercase, and non-salesy", () => {
  const suggestions = normalizeStudioCaptionSuggestions([
    "Order grilled chicken platter tonight",
    "DM us for one tonight 🍗",
    "made fresh tonight",
    "TRY IT NOW!!!",
    "premium limited offer",
  ]);

  assert.ok(
    suggestions.includes("order grilled chicken platter tonight"),
    "order-driven goals should stay specific to the dish instead of sounding generic"
  );
  assert.ok(
    suggestions.includes("dm us for one tonight 🍗"),
    "order-driven goals should reduce friction with a simple friendly next step"
  );
  assert.ok(
    suggestions.includes("made fresh tonight"),
    "order-driven goals should emphasize immediate payoff in plain language"
  );
  assert.equal(
    suggestions.some((suggestion) => /exclusive|premium|limited offer|conversion/i.test(suggestion)),
    false,
    "chips should avoid professional or sales-heavy phrasing"
  );
  assert.equal(
    suggestions.every((suggestion) => suggestion === suggestion.toLowerCase()),
    true,
    "all suggestions should stay lowercase"
  );
});

test("readCachedStudioCaptionSuggestions reuses persisted suggestion chips when they are already valid", () => {
  const suggestions = readCachedStudioCaptionSuggestions({
    caption_suggestions: [
      "new this week ✨",
      "try it tonight",
      "here for a short time 🍽️",
      "come grab one today",
    ],
  });

  assert.deepEqual(suggestions, [
    "new this week ✨",
    "try it tonight",
    "here for a short time 🍽️",
    "come grab one today",
  ]);
});

test("generateStudioCaptionSuggestions uses low reasoning for GPT-5.4 Mini", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalCaptionModel = process.env.STUDIO_CAPTION_SUGGESTION_MODEL;
  const requests = [];

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestions: [
                  "order one tonight 🍗",
                  "made fresh today",
                  "come grab one now 🍟",
                  "hot and ready now",
                ],
              }),
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_CAPTION_SUGGESTION_MODEL = "openai/gpt-5.4-mini";

  try {
    const suggestions = await generateStudioCaptionSuggestions({
      project: {
        creative_package: {
          image_analysis: {
            dish_type: "grilled chicken platter",
            subject_name: "grilled chicken platter",
          },
          question_answers: {
            business_objective: "push direct online orders",
          },
        },
      },
      restaurant: {
        name: "Grill House",
      },
    });

    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, "openai/gpt-5.4-mini");
    assert.deepEqual(requests[0].reasoning, {
      effort: "low",
    });
    assert.equal("temperature" in requests[0], false);
    assert.equal(suggestions.length, 4);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalCaptionModel === undefined) {
      delete process.env.STUDIO_CAPTION_SUGGESTION_MODEL;
    } else {
      process.env.STUDIO_CAPTION_SUGGESTION_MODEL = originalCaptionModel;
    }
  }
});

import test from "node:test";
import assert from "node:assert/strict";

import {
  buildShotPlanFromSeedanceCanon,
  compileSeedancePromptFromCanon,
  SEEDANCE_COMPILER_VERSION,
  SEEDANCE_PLANNER_VERSION,
  validateSeedancePlanningResponse,
} from "../../web/src/lib/studio-seedance-compiler.js";

function createPlanningContext(overrides = {}) {
  return {
    imageAnalysis: {
      subject_name: "Falafel pita sandwich",
      dish_type: "Falafel pita sandwich",
      texture_signals: ["crisp fried exterior", "warm pita"],
      plausible_motion_moments: ["sauce being drizzled into the pita"],
      visual_risks: ["invisible hand interactions", "continuity drift"],
      plating_style: "restaurant plating",
      ...overrides.imageAnalysis,
    },
    restaurantContextSnapshot: {
      restaurant_name: "Big Chungus Diner",
      brand_voice: "Warm, authentic, and community-focused",
      summary:
        "Big Chungus Diner is a lebanese restaurant with a Warm, authentic, and community-focused brand voice and Cozy, welcoming, and spacious with a focus on warm hospitality atmosphere. Menu highlights unavailable. Instagram + Facebook connected.",
      ...overrides.restaurantContextSnapshot,
    },
    trendSnapshot: {
      patterns: ["hero plate lock-off", "clean reveal motion"],
      ...overrides.trendSnapshot,
    },
    policyProfile: {
      hands_only: true,
      partial_human_ok: true,
      bite_mouth_only: false,
      unidentifiable_diner_ok: false,
      faces_allowed: false,
      ...overrides.policyProfile,
    },
    userIntentContract: {
      explicit_wants: ["Make it fast and punchy."],
      intent_summary: "Create a fast, premium falafel pita reel.",
      ...overrides.userIntentContract,
    },
    selectedCreativeModeLabel: "Punchy Fast",
    optimizationPolicy: "maximize engagement, retention, and appetite payoff while protecting first-frame continuity and physical realism",
    priorAnswers: {
      business_objective: "Boost DMs and orders",
      ...overrides.priorAnswers,
    },
    performancePriors: overrides.performancePriors || [],
    rankedStrategies: overrides.rankedStrategies || [],
    ...overrides,
  };
}

function createBeat({
  beatId,
  start,
  end,
  shotType,
  action,
  camera,
  lens,
  motion,
  audioCue = "tight sync accents",
  continuityNote = "keep the same sandwich, same plated state, and same restaurant context",
  actorVisibility = "none",
  visibleCause = "camera movement only while the plated sandwich stays physically still",
  stateAnchor = "same falafel pita sandwich, same plate, same restaurant context",
  changeFromPrevious = "switch to a clearly new lens, framing distance, and camera path",
  transitionToNext = "hard cut on the next accent",
  sensoryGoal = "appetite texture detail",
  conversionRole = "appetite momentum",
} = {}) {
  return {
    beat_id: beatId,
    start_sec: start,
    end_sec: end,
    shot_type: shotType,
    action,
    camera,
    lens,
    motion,
    sensory_goal: sensoryGoal,
    audio_cue: audioCue,
    continuity_note: continuityNote,
    actor_visibility: actorVisibility,
    visible_cause: visibleCause,
    state_anchor: stateAnchor,
    change_from_previous: changeFromPrevious,
    transition_to_next: transitionToNext,
    conversion_role: conversionRole,
  };
}

function buildBeatSet({ energy = "balanced", subjectName = "Falafel pita sandwich" } = {}) {
  if (energy === "slow") {
    return [
      createBeat({
        beatId: "beat_1",
        start: 0.0,
        end: 1.4,
        shotType: "texture-led opening lock",
        camera: "tight overhead settle into the exact opening frame",
        lens: "65mm macro",
        action: `Start on the exact plated ${subjectName.toLowerCase()} and let the camera breathe into the opening texture.`,
        motion: "camera-only settle with a soft editorial drift",
        changeFromPrevious: "opening frame lock",
      }),
      createBeat({
        beatId: "beat_2",
        start: 1.4,
        end: 2.8,
        shotType: "lateral surface glide",
        camera: "slow side glide across the browned crust",
        lens: "50mm close",
        action: "Slide laterally across the surface to make the warmth and gloss feel close.",
        motion: "camera-only lateral move while the dish stays unchanged",
        changeFromPrevious: "move from overhead to side glide and change the lens feel",
        transitionToNext: "soft match cut into the next angle",
      }),
      createBeat({
        beatId: "beat_3",
        start: 2.8,
        end: 4.3,
        shotType: "hands-on motif reveal",
        camera: "three-quarter angle with a small forward creep",
        lens: "40mm close",
        action: "Begin the first clean drizzle into the pita while the same sandwich stays fully continuous.",
        motion: "visible hand-driven drizzle with stable screen direction",
        actorVisibility: "hands_only",
        visibleCause: "a visible hand in frame causes the sauce drizzle into the pita",
        changeFromPrevious: "introduce hands and a new three-quarter angle instead of camera-only motion",
        transitionToNext: "clean cut timed to the drizzle contact",
      }),
      createBeat({
        beatId: "beat_4",
        start: 4.3,
        end: 5.8,
        shotType: "detail compression insert",
        camera: "compressed side detail on the sauce landing point",
        lens: "100mm macro",
        action: "Compress into the exact sauce contact point for a richer texture proof without changing the plated state.",
        motion: "small hand-driven continuation of the same drizzle story",
        actorVisibility: "hands_only",
        visibleCause: "the same visible hand keeps the drizzle physically connected",
        changeFromPrevious: "switch to a compressed macro insert and isolate the contact point",
        transitionToNext: "precise hard cut into the finishing reframe",
      }),
      createBeat({
        beatId: "beat_5",
        start: 5.8,
        end: 8.0,
        shotType: "premium reframe release",
        camera: "low three-quarter rise that reveals crust and filling depth",
        lens: "32mm wide close",
        action: "Ease out into a richer plated view while the same drizzle story finishes and the dish stays believable.",
        motion: "camera-led rise with the food settling naturally under gravity",
        actorVisibility: "hands_only",
        visibleCause: "gravity and the last visible hand release keep the motion grounded",
        changeFromPrevious: "go from macro compression to a lower, wider reveal with vertical rise",
        transitionToNext: "hard cut into the final premium hold",
      }),
      createBeat({
        beatId: "beat_6",
        start: 8.0,
        end: 9.0,
        shotType: "last-second hero resolve",
        camera: "clean centered final hero with no extra movement",
        lens: "55mm clean hero",
        action: `Return to the same plated ${subjectName.toLowerCase()} for one last polished second that still feels alive.`,
        motion: "minimal final settle only",
        changeFromPrevious: "strip away the prior movement and land in a clean final hero frame",
        transitionToNext: "",
        conversionRole: "Boost DMs and orders",
      }),
    ];
  }

  if (energy === "high") {
    return [
      createBeat({
        beatId: "beat_1",
        start: 0.0,
        end: 0.7,
        shotType: "opening impact lock",
        camera: "exact opening frame with a violent texture-led surge",
        lens: "90mm macro",
        action: `Start on the exact plated ${subjectName.toLowerCase()} and explode into the opening beat without changing the dish.`,
        motion: "camera-only impact surge from the opening frame",
        changeFromPrevious: "opening frame lock",
      }),
      createBeat({
        beatId: "beat_2",
        start: 0.7,
        end: 1.5,
        shotType: "low sweep pass",
        camera: "fast low lateral sweep across the crust edge",
        lens: "28mm wide close",
        action: "Whip into a low sweep that reveals heat, gloss, and surface depth while the dish stays unchanged.",
        motion: "camera-only lateral whip with no food drift",
        changeFromPrevious: "drop from macro to a low wide sweep with a new path",
        transitionToNext: "smash cut on the next percussion hit",
      }),
      createBeat({
        beatId: "beat_3",
        start: 1.5,
        end: 2.3,
        shotType: "overhead editorial snap",
        camera: "top-down snap reframe over the plated center",
        lens: "50mm overhead clean",
        action: "Snap overhead to reset the geometry and make the same plated state feel newly graphic.",
        motion: "camera-only snap reframe with disciplined continuity",
        changeFromPrevious: "switch from low sweep to top-down geometry and a cleaner lens",
        transitionToNext: "graphic hard cut into the first hand-driven beat",
      }),
      createBeat({
        beatId: "beat_4",
        start: 2.3,
        end: 3.2,
        shotType: "motif ignition",
        camera: "tight three-quarter hand entry",
        lens: "40mm close action lens",
        action: "Start the first clean sauce drizzle into the pita from the same connection point.",
        motion: "visible hand-driven drizzle with premium speed",
        actorVisibility: "hands_only",
        visibleCause: "a visible hand in frame causes the sauce drizzle into the pita",
        changeFromPrevious: "introduce human cause and rotate from overhead into a tighter three-quarter angle",
        transitionToNext: "speed-ramped cut into the follow-through",
      }),
      createBeat({
        beatId: "beat_5",
        start: 3.2,
        end: 4.3,
        shotType: "compressed follow-through",
        camera: "tight side compression that follows the same drizzle path",
        lens: "85mm compressed close-up",
        action: "Stay on the same drizzle story but compress the frame so the texture feels denser and more expensive.",
        motion: "same hand-driven drizzle with a stronger angle shift",
        actorVisibility: "hands_only",
        visibleCause: "the same visible hand keeps the drizzle physically grounded",
        changeFromPrevious: "tighten into a compressed side follow instead of another three-quarter pass",
        transitionToNext: "hard cut timed to the densest texture moment",
      }),
      createBeat({
        beatId: "beat_6",
        start: 4.3,
        end: 5.4,
        shotType: "near-subliminal insert",
        camera: "micro insert on the sauce contact point",
        lens: "110mm macro insert",
        action: "Fire a short insert on the exact sauce landing point to intensify the same physical story.",
        motion: "tiny hand-driven continuation with no dish drift",
        actorVisibility: "hands_only",
        visibleCause: "the same visible hand keeps the sauce path continuous",
        changeFromPrevious: "switch from compressed follow to a near-subliminal insert macro",
        transitionToNext: "percussive cut into the rebound angle",
      }),
      createBeat({
        beatId: "beat_7",
        start: 5.4,
        end: 6.6,
        shotType: "rebound wide close",
        camera: "wide close rebound that lets the plated geometry breathe again",
        lens: "24mm dynamic close",
        action: "Rebound into a wider close frame so the same plated sandwich feels bigger and faster without adding new events.",
        motion: "camera-led rebound while the same drizzle story completes",
        actorVisibility: "hands_only",
        visibleCause: "the visible hand exit and gravity keep the motion believable",
        changeFromPrevious: "jump from insert macro to a wider close rebound with more environment",
        transitionToNext: "snap cut into the finishing detail proof",
      }),
      createBeat({
        beatId: "beat_8",
        start: 6.6,
        end: 8.0,
        shotType: "finishing crust proof",
        camera: "side angle rise across the browned edge and filling",
        lens: "35mm angled close",
        action: "Use one last dynamic proof beat to show crust, filling, and warmth while the same sandwich stays locked.",
        motion: "camera-led rise with only natural food settling",
        actorVisibility: "none",
        visibleCause: "camera movement only while the plated sandwich stays physically still",
        changeFromPrevious: "remove the hand and pivot into a side rise focused on the crust edge",
        transitionToNext: "hard cut into the final hero return",
      }),
      createBeat({
        beatId: "beat_9",
        start: 8.0,
        end: 9.0,
        shotType: "last-second hero return",
        camera: "clean centered final hero with a subtle living settle",
        lens: "55mm premium hero",
        action: `Return to the same plated ${subjectName.toLowerCase()} for a final premium second only.`,
        motion: "minimal final settle only",
        changeFromPrevious: "strip away the aggressive motion and land in a clean last-second hero",
        transitionToNext: "",
        conversionRole: "Boost DMs and orders",
      }),
    ];
  }

  return [
    createBeat({
      beatId: "beat_1",
      start: 0.0,
      end: 0.9,
      shotType: "texture-led hook",
      camera: "exact opening frame with a quick texture-led lift",
      lens: "80mm macro",
      action: `Start on the exact plated ${subjectName.toLowerCase()} and give the first beat immediate appetite lift.`,
      motion: "camera-only snap into focus with no dish drift",
      changeFromPrevious: "opening frame lock",
    }),
    createBeat({
      beatId: "beat_2",
      start: 0.9,
      end: 1.9,
      shotType: "low-angle sweep",
      camera: "quick low sweep across the crust line",
      lens: "28mm wide close",
      action: "Move low and fast so the same plated sandwich feels hotter and more dimensional.",
      motion: "camera-only low sweep while the dish stays unchanged",
      changeFromPrevious: "shift from macro to low-angle sweep and widen the lens",
      transitionToNext: "smash cut on the next accent",
    }),
    createBeat({
      beatId: "beat_3",
      start: 1.9,
      end: 3.1,
      shotType: "overhead proof",
      camera: "top-down reset across the plated center",
      lens: "45mm overhead clean",
      action: "Reset overhead so the plated state stays the same but the geometry feels fresh.",
      motion: "camera-only overhead reframe with disciplined continuity",
      changeFromPrevious: "swap to a top-down angle and remove the low sweep path",
      transitionToNext: "graphic hard cut into the first hand beat",
    }),
    createBeat({
      beatId: "beat_4",
      start: 3.1,
      end: 4.4,
      shotType: "hands-on motif start",
      camera: "tight three-quarter hand entry",
      lens: "40mm close action lens",
      action: "Begin the first clean sauce drizzle into the pita while the same sandwich stays fully continuous.",
      motion: "visible hand-driven drizzle with premium control",
      actorVisibility: "hands_only",
      visibleCause: "a visible hand in frame causes the sauce drizzle into the pita",
      changeFromPrevious: "introduce human cause and rotate into a tighter three-quarter angle",
      transitionToNext: "speed-ramped cut into the follow-through",
    }),
    createBeat({
      beatId: "beat_5",
      start: 4.4,
      end: 5.8,
      shotType: "compressed follow-through",
      camera: "tight side compression on the same drizzle path",
      lens: "85mm compressed close-up",
      action: "Keep the same drizzle story going but compress the frame so the texture feels denser and more premium.",
      motion: "same hand-driven drizzle with a stronger angle shift",
      actorVisibility: "hands_only",
      visibleCause: "the same visible hand keeps the drizzle physically grounded",
      changeFromPrevious: "tighten into a compressed side follow instead of repeating the three-quarter angle",
      transitionToNext: "hard cut timed to the densest texture moment",
    }),
    createBeat({
      beatId: "beat_6",
      start: 5.8,
      end: 8.0,
      shotType: "crust-and-fill reveal",
      camera: "wider close rise that shows crust and filling depth",
      lens: "26mm dynamic close",
      action: "Open the frame back up so the same plated sandwich feels more dimensional and ready to order.",
      motion: "camera-led rise with the food settling naturally",
      actorVisibility: "none",
      visibleCause: "camera movement only while the plated sandwich stays physically still",
      changeFromPrevious: "remove the hand, widen the lens, and change to a rising reveal",
      transitionToNext: "hard cut into the final hero second",
    }),
    createBeat({
      beatId: "beat_7",
      start: 8.0,
      end: 9.0,
      shotType: "last-second hero resolve",
      camera: "clean centered final hero with almost no movement",
      lens: "55mm premium hero",
      action: `Return to the same plated ${subjectName.toLowerCase()} for one final premium second only.`,
      motion: "minimal final settle only",
      changeFromPrevious: "drop the dynamic rise and land in a clean final hero frame",
      transitionToNext: "",
      conversionRole: "Boost DMs and orders",
    }),
  ];
}

function createCanon(overrides = {}) {
  const subjectName = overrides.subject?.name || "Falafel pita sandwich";
  const pacing = overrides.action_arc?.pacing || "balanced premium pacing";
  const energy =
    overrides.overall_energy ||
    (/\bslow|quiet|luxe|measured\b/i.test(pacing)
      ? "LOW AND CONTROLLED"
      : /\bfast|punchy|rapid|high\b/i.test(pacing)
        ? "HIGH IMPACT"
        : "BALANCED PREMIUM");
  const beats = overrides.beats || buildBeatSet({
    energy: /\bslow|quiet|luxe|measured\b/i.test(energy)
      ? "slow"
      : /\bhigh|impact|punchy|rapid|fast\b/i.test(energy)
        ? "high"
        : "balanced",
    subjectName,
  });

  return {
    compiler_version: SEEDANCE_COMPILER_VERSION,
    planner_version: SEEDANCE_PLANNER_VERSION,
    clip_mode: "single_clip_image_to_video",
    render_strategy: "agentic_production_brief",
    first_frame_binding:
      "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.",
    optimization_policy:
      "maximize engagement, retention, and appetite payoff while protecting first-frame continuity and physical realism",
    creative_mode: "Punchy Fast",
    restaurant_context:
      "Big Chungus Diner is a lebanese restaurant with a warm and community-focused brand voice.",
    subject: {
      name: subjectName,
      dish_type: subjectName,
      plating_style: "restaurant plating",
      restaurant_name: "Big Chungus Diner",
      texture_signals: ["crisp fried exterior", "warm pita"],
      ...(overrides.subject || {}),
    },
    continuity_locks: [
      `Keep the same ${subjectName.toLowerCase()}, same ingredients, same plating family, and same restaurant setting across the full 9.0 seconds.`,
    ],
    realism_locks: [
      "Keep every food motion physically plausible, ingredient-true, and visibly caused by a hand, utensil, heat source, or gravity in frame.",
    ],
    action_arc: {
      summary:
        "Open on the exact first frame, build through one coherent drizzle story, and finish on a premium last-second resolve.",
      hook: `Open on ${subjectName.toLowerCase()} already locked to the plated first frame.`,
      pacing,
      goal: "Boost DMs and orders",
      bite_human_framing: "",
      realism_lock:
        "live-action restaurant realism with no invisible interaction and no unsupported food transformations",
      end_state_requirement:
        `Return to the same plated ${subjectName.toLowerCase()} for no more than one final premium second.`,
      ...(overrides.action_arc || {}),
    },
    camera_language:
      "Use bold shot changes, wider lens variety, and sharper editorial contrast rather than repeated push-ins.",
    style_language:
      "billion-dollar food-ad realism with high polish, aggressive shot distinction, and disciplined physical continuity",
    production_target:
      "billion-dollar food-ad polish, premium appetite detail, and decisive editorial energy",
    expansion_policy:
      "Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting.",
    trend_informed_staging: ["graphic reset angles", "hard-cut appetite rhythm"],
    audio_direction:
      "Percussive energy that accelerates through the middle beats and clears space for the last-second resolve.",
    concept:
      "Open on the exact first frame, push one coherent drizzle story through clearly distinct shots, then land a short premium resolve.",
    overall_energy: energy,
    transition_rules: {
      style:
        "Mix hard cuts with select creative editorial transitions when they sharpen the energy.",
      pacing:
        "Cut faster through the middle of the clip and reserve the cleanest final second for the resolve.",
      forbidden: ["lazy dissolves", "morph transitions", "soft generic fades"],
      ...(overrides.transition_rules || {}),
    },
    primary_motion_motif: "sauce being drizzled into the pita",
    human_interaction_mode: "hands_only",
    visible_cause_rule:
      "Any food movement must show the hand, utensil, heat source, or gravity cue causing it.",
    hero_return_max_sec: 1.0,
    beats,
    end_state:
      `Return to the same plated ${subjectName.toLowerCase()} for no more than one final premium second.`,
    hard_locks: [
      "No readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text.",
      "No visible faces, eyes, or full heads.",
      "Hands, forearms, and mouths only when human interaction is needed.",
    ],
    constraint_audit: [
      {
        instruction: "Make it fast and punchy.",
        status: "preserved",
        reason: "The canon keeps high editorial energy with disciplined continuity.",
      },
    ],
    needs_clarification: false,
    clarification_reason: "",
    ...Object.fromEntries(
      Object.entries(overrides).filter(([key]) => !["subject", "action_arc"].includes(key))
    ),
    subject: {
      name: subjectName,
      dish_type: subjectName,
      plating_style: "restaurant plating",
      restaurant_name: "Big Chungus Diner",
      texture_signals: ["crisp fried exterior", "warm pita"],
      ...(overrides.subject || {}),
    },
    action_arc: {
      summary:
        "Open on the exact first frame, build through one coherent drizzle story, and finish on a premium last-second resolve.",
      hook: `Open on ${subjectName.toLowerCase()} already locked to the plated first frame.`,
      pacing,
      goal: "Boost DMs and orders",
      bite_human_framing: "",
      realism_lock:
        "live-action restaurant realism with no invisible interaction and no unsupported food transformations",
      end_state_requirement:
        `Return to the same plated ${subjectName.toLowerCase()} for no more than one final premium second.`,
      ...(overrides.action_arc || {}),
    },
  };
}

function createPlannerResponse(canonOverrides = {}) {
  const canon = createCanon(canonOverrides);
  return {
    candidate_concepts: [
      {
        id: "concept_primary",
        label: "Punchy Fast Director's Cut",
        summary: "A dense, high-energy food film built around one coherent physical story.",
        hook_strategy: "Lock the opening frame, then break into immediate editorial lift.",
        pacing_profile: canon.action_arc.pacing,
        production_style: "premium food-ad realism",
        platform_emphasis: "short-form retention",
        conversion_emphasis: canon.action_arc.goal,
        sensory_emphasis: canon.subject.texture_signals.join(", "),
        why_this_concept:
          "It creates strong shot variety without sacrificing realism or dish continuity.",
      },
    ],
    selected_concept: {
      id: "concept_primary",
      label: "Punchy Fast Director's Cut",
      summary: "A dense, high-energy food film built around one coherent physical story.",
      hook_strategy: "Lock the opening frame, then break into immediate editorial lift.",
      pacing_profile: canon.action_arc.pacing,
      production_style: "premium food-ad realism",
      platform_emphasis: "short-form retention",
      conversion_emphasis: canon.action_arc.goal,
      sensory_emphasis: canon.subject.texture_signals.join(", "),
      why_this_concept:
        "It creates strong shot variety without sacrificing realism or dish continuity.",
    },
    constraint_audit: canon.constraint_audit,
    needs_clarification: false,
    clarification_reason: "",
    seedance_planning_canon: canon,
  };
}

test("compileSeedancePromptFromCanon emits the restored prose Seedance prompt with a plain-text beat map", () => {
  const prompt = compileSeedancePromptFromCanon(createCanon());
  const beatMapLines = prompt
    .split("\n")
    .filter((line) => /^\d+\.\d-\d+\.\ds: /i.test(line));

  assert.match(
    prompt,
    /^Create one 9\.0s 9:16 vertical restaurant billion-dollar food commercial from the provided first-frame image\./
  );
  assert.match(prompt, /Optimization policy:/);
  assert.doesNotMatch(prompt, /Creative mode:/);
  assert.doesNotMatch(prompt, /Restaurant context:/);
  assert.match(prompt, /Dish continuity lock:/);
  assert.match(prompt, /Concept summary:/);
  assert.match(prompt, /Premium production target:/);
  assert.match(prompt, /Moderate expansion only from the first-frame image\./);
  assert.match(prompt, /Trend signals:/);
  assert.match(prompt, /Beat map:/);
  assert.match(
    prompt,
    /Hard bans: no readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text\./
  );
  assert.match(
    prompt,
    /Hard bans: no visible faces, eyes, or full heads\. Hands, forearms, and mouths only when interacting with food\./
  );
  assert.match(
    prompt,
    /Do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations\./
  );
  assert.equal(beatMapLines.length >= 6, true);
  assert.match(
    beatMapLines[0],
    /^0\.0-0\.8s: .* Camera: .* Motion: .* Sensory goal: .* Conversion role: .*\.$/
  );
  assert.doesNotMatch(prompt, /"title"|"transition_rules"|"continuity_rules"|"creative_pacing_rule"|"shot_list"|"directing_notes"/i);
});

test("buildShotPlanFromSeedanceCanon restores the historical beat timing windows for each creative mode", () => {
  const cases = [
    {
      creativeMode: "Punchy Fast",
      expectedWindows: [
        [0.0, 0.8],
        [0.8, 1.6],
        [1.6, 2.5],
        [2.5, 3.5],
        [3.5, 4.7],
        [4.7, 5.9],
        [5.9, 7.2],
        [7.2, 9.0],
      ],
    },
    {
      creativeMode: "Trend-Chasing",
      expectedWindows: [
        [0.0, 0.8],
        [0.8, 1.6],
        [1.6, 2.5],
        [2.5, 3.5],
        [3.5, 4.7],
        [4.7, 5.9],
        [5.9, 7.2],
        [7.2, 9.0],
      ],
    },
    {
      creativeMode: "Luxe Premium",
      expectedWindows: [
        [0.0, 1.8],
        [1.8, 3.4],
        [3.4, 5.1],
        [5.1, 6.9],
        [6.9, 9.0],
      ],
    },
    {
      creativeMode: "ASMR Texture",
      expectedWindows: [
        [0.0, 1.3],
        [1.3, 2.7],
        [2.7, 4.2],
        [4.2, 5.7],
        [5.7, 7.2],
        [7.2, 9.0],
      ],
    },
    {
      creativeMode: "Heat Action",
      expectedWindows: [
        [0.0, 1.1],
        [1.1, 2.4],
        [2.4, 3.8],
        [3.8, 5.2],
        [5.2, 6.9],
        [6.9, 9.0],
      ],
    },
  ];

  for (const { creativeMode, expectedWindows } of cases) {
    const shotPlan = buildShotPlanFromSeedanceCanon(
      createCanon({ creative_mode: creativeMode })
    );

    assert.deepEqual(
      shotPlan.map((beat) => [beat.start_sec, beat.end_sec]),
      expectedWindows,
      `${creativeMode} should use the historical beat windows`
    );
  }
});

test("validateSeedancePlanningResponse accepts pacing-based shot counts for slow, balanced, and high-energy briefs", () => {
  const planningContext = createPlanningContext();
  const slow = validateSeedancePlanningResponse({
    response: createPlannerResponse({
      overall_energy: "LOW AND CONTROLLED",
      action_arc: { pacing: "slow luxe pacing" },
      beats: buildBeatSet({ energy: "slow" }),
    }),
    planningContext,
  });
  const balanced = validateSeedancePlanningResponse({
    response: createPlannerResponse({
      overall_energy: "BALANCED PREMIUM",
      action_arc: { pacing: "balanced premium pacing" },
      beats: buildBeatSet({ energy: "balanced" }),
    }),
    planningContext,
  });
  const high = validateSeedancePlanningResponse({
    response: createPlannerResponse({
      overall_energy: "HIGH IMPACT",
      action_arc: { pacing: "fast punchy pacing" },
      beats: buildBeatSet({ energy: "high" }),
    }),
    planningContext,
  });

  assert.equal(slow.ok, true);
  assert.equal(balanced.ok, true);
  assert.equal(high.ok, true);
});

test("validateSeedancePlanningResponse rejects under-shot high-energy briefs", () => {
  const planningContext = createPlanningContext();
  const response = createPlannerResponse({
    overall_energy: "HIGH IMPACT",
    action_arc: { pacing: "fast punchy pacing" },
    beats: buildBeatSet({ energy: "slow" }),
  });

  const validation = validateSeedancePlanningResponse({
    response,
    planningContext,
  });

  assert.equal(validation.ok, false);
  assert.equal(
    validation.errors.some((error) => error.code === "shot_count_profile_mismatch"),
    true
  );
});

test("validateSeedancePlanningResponse rejects adjacent shots that only tighten the same angle", () => {
  const planningContext = createPlanningContext();
  const beats = buildBeatSet({ energy: "balanced" });
  beats[2] = {
    ...beats[2],
    shot_type: beats[1].shot_type,
    camera: "same side glide but tighter on the same angle",
    lens: beats[1].lens,
    motion: "same lateral sweep but slightly tighter",
    change_from_previous: "same angle but tighter",
  };

  const validation = validateSeedancePlanningResponse({
    response: createPlannerResponse({
      beats,
    }),
    planningContext,
  });

  assert.equal(validation.ok, false);
  assert.equal(
    validation.errors.some((error) => error.code === "shot_distinctness_broken"),
    true
  );
});

test("validateSeedancePlanningResponse rejects missing transition rules on non-final shots", () => {
  const planningContext = createPlanningContext();
  const beats = buildBeatSet({ energy: "balanced" }).map((beat, index, allBeats) =>
    index === allBeats.length - 1
      ? beat
      : {
          ...beat,
          transition_to_next: index === 1 ? "" : beat.transition_to_next,
        }
  );

  const validation = validateSeedancePlanningResponse({
    response: createPlannerResponse({ beats }),
    planningContext,
  });

  assert.equal(validation.ok, false);
  assert.equal(
    validation.errors.some((error) => error.code === "transition_missing"),
    true
  );
});

test("validateSeedancePlanningResponse rejects hero returns that last more than one second", () => {
  const planningContext = createPlanningContext();
  const beats = buildBeatSet({ energy: "balanced" });
  beats[beats.length - 1] = {
    ...beats[beats.length - 1],
    start_sec: 7.5,
    end_sec: 9.0,
    action: "Return to the original plated hero composition and hold it as the final resolve.",
  };
  beats[beats.length - 2] = {
    ...beats[beats.length - 2],
    start_sec: 5.8,
    end_sec: 7.5,
  };

  const validation = validateSeedancePlanningResponse({
    response: createPlannerResponse({ beats }),
    planningContext,
  });

  assert.equal(validation.ok, false);
  assert.equal(
    validation.errors.some((error) => error.code === "hero_return_too_long"),
    true
  );
});

test("validateSeedancePlanningResponse rejects invisible food pickup beats", () => {
  const planningContext = createPlanningContext();
  const beats = buildBeatSet({ energy: "balanced" });
  beats[3] = {
    ...beats[3],
    actor_visibility: "none",
    visible_cause: "",
    action: "Lift the sandwich off the plate toward camera with no visible human interaction.",
    motion: "the sandwich rises through space on its own",
  };

  const validation = validateSeedancePlanningResponse({
    response: createPlannerResponse({
      primary_motion_motif: "the sandwich lifts toward camera",
      beats,
    }),
    planningContext,
  });

  assert.equal(validation.ok, false);
  assert.match(
    validation.errors.map((error) => error.code).join(" "),
    /realism_/i
  );
});

import test from "node:test";
import assert from "node:assert/strict";

import {
  analyzeStudioImage,
  buildCreativePackage,
  buildRestaurantContextSnapshot,
  buildSeedancePrompt,
  buildTrendCacheKey,
  fetchTrendSignals,
  planConversation,
  rankCreativePlaybookStrategies,
} from "../../web/src/lib/studio-agent.js";

function createImageAnalysis(overrides = {}) {
  return {
    subject_name: "Birria taco",
    dish_type: "Birria taco",
    cuisine_clues: ["Mexican"],
    texture_signals: ["glossy braised meat", "crisp tortilla edge"],
    plausible_motion_moments: ["cheese pull", "consomme dip"],
    plating_style: "street-food close-up",
    visual_risks: [],
    confidence: 0.88,
    summary: "Birria taco hero shot with crisp edges and glossy braised filling",
    ...overrides,
  };
}

function createRestaurantContextSnapshot(overrides = {}) {
  return {
    project_id: "project-1",
    restaurant_id: "restaurant-1",
    restaurant_name: "Birria House",
    cuisine_type: "Mexican",
    brand_voice: "bold and craveable",
    atmosphere: "fast casual",
    website_url: "https://birria.example",
    website_slug: "birria-house",
    ordering_site_type: "clover",
    menu_highlights: [
      {
        name: "Birria Taco",
        description: "Braised beef, cheese, onion, cilantro",
        category: "Tacos",
      },
    ],
    channel_connections: {
      instagram: true,
      facebook: true,
    },
    brand_logo: {
      status: "ready",
      url: "https://cdn.example/logo.png",
      source_url: "https://cdn.example/logo-source.png",
    },
    activation_candidates: [],
    summary:
      "Birria House is a mexican restaurant with a bold and craveable brand voice. Menu highlights: Birria Taco. Instagram + Facebook connected.",
    ...overrides,
  };
}

function countMatches(value, pattern) {
  return [...String(value || "").matchAll(pattern)].length;
}

function getMainPrompt(creativePackage) {
  return String(creativePackage?.generation_package?.main_prompt || "");
}

function extractBeatMapLines(prompt) {
  return String(prompt || "")
    .split("\n")
    .filter((line) => /^\d+\.\d-\d+\.\ds: /i.test(line));
}

function assertLegacySeedancePrompt(prompt) {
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
  assert.doesNotMatch(
    prompt,
    /"title"|"transition_rules"|"continuity_rules"|"creative_pacing_rule"|"shot_list"|"directing_notes"/i
  );
}

function assertPromptBeatMapMatchesShotPlan(creativePackage) {
  const prompt = getMainPrompt(creativePackage);
  const beatMapLines = extractBeatMapLines(prompt);
  const shotPlan = Array.isArray(creativePackage?.shot_plan)
    ? creativePackage.shot_plan
    : [];

  assert.equal(beatMapLines.length, shotPlan.length);

  for (let index = 0; index < shotPlan.length; index += 1) {
    const beat = shotPlan[index];
    const line = beatMapLines[index];

    assert.match(
      line,
      new RegExp(
        `^${beat.start_sec.toFixed(1)}-${beat.end_sec.toFixed(1)}s: .* Camera: .* Motion: .* Sensory goal: .* Conversion role: .*\\.$`
      )
    );
  }
}

function buildMockTrendTranslation(trendSignals = []) {
  return trendSignals.map((signal) => {
    const normalized = String(signal || "").toLowerCase();
    if (normalized.includes("hero plate lock-off")) return "disciplined hero plate hold";
    if (normalized.includes("clean reveal motion")) return "clean reveal continuity";
    if (normalized.includes("rapid hook")) return "sub-one-second hook";
    if (normalized.includes("scroll-stopping first half-second")) {
      return "instant stop-scroll opening";
    }
    if (normalized.includes("tight macro angle changes")) return "tight tactile angle progression";
    return String(signal || "").trim();
  });
}

const TEST_SEEDANCE_COMPILER_VERSION = "seedance_2_0_compiler_v8";
const TEST_SEEDANCE_PLANNER_VERSION = "seedance_creative_director_v4";

function selectPrimaryMotionMotif(planningContext) {
  return String(
    planningContext?.imageAnalysis?.plausible_motion_moments?.[0] ||
      "one appetite-triggering movement"
  ).trim();
}

function motifUsesNaturalCause(primaryMotionMotif) {
  return /\b(steam|sizzle|heat|smoke|condensation|bubble|resting)\b/i.test(
    String(primaryMotionMotif || "")
  );
}

function buildBeatStateAnchor(subjectName, planningContext) {
  const platingStyle =
    planningContext?.imageAnalysis?.plating_style || "restaurant plating";
  const restaurantName =
    planningContext?.restaurantContextSnapshot?.restaurant_name || "restaurant";
  return `same ${subjectName.toLowerCase()}, same ${platingStyle.toLowerCase()}, same ${restaurantName} restaurant context`;
}

function buildBeatExecution({ motionRole, primaryMotionMotif }) {
  if (motionRole === "bite") {
    return {
      actor_visibility: "mouth_only",
      visible_cause: "the diner's mouth enters frame below the nose to cause the bite payoff",
    };
  }

  if (motionRole === "motif") {
    if (motifUsesNaturalCause(primaryMotionMotif)) {
      return {
        actor_visibility: "none",
        visible_cause:
          "heat from the plated dish causes the visible steam and texture shift",
      };
    }

    return {
      actor_visibility: "hands_only",
      visible_cause: `a visible hand or utensil in frame causes ${primaryMotionMotif}`,
    };
  }

  return {
    actor_visibility: "none",
    visible_cause: "camera movement only while the plated dish stays physically still",
  };
}

function buildMockBeatPackage({
  subjectName,
  primaryMotionMotif,
  wantsBirdseye,
  wantsSlow,
  wantsBite,
  businessObjective,
  imageAnalysis,
  restaurantContext,
}) {
  const stateAnchor = buildBeatStateAnchor(subjectName, {
    imageAnalysis,
    restaurantContextSnapshot: restaurantContext,
  });
  const textureSignals = imageAnalysis?.texture_signals || ["craveable texture detail"];
  const highEnergy = !wantsSlow;
  const beatTimes = highEnergy
    ? [0.0, 0.7, 1.6, 2.5, 3.6, 4.8, 6.2, 8.0, 9.0]
    : [0.0, 1.4, 2.8, 4.3, 5.8, 8.0, 9.0];
  const highBeatSpecs = wantsBite
    ? [
        {
          shot_type: wantsBirdseye ? "overhead impact hook" : "texture-led impact hook",
          action: `Hook with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
          camera: wantsBirdseye ? "birdseye opening lock with a fast editorial lift" : "extreme macro hero angle with a fast editorial lift",
          lens: wantsBirdseye ? "45mm overhead clean" : "90mm macro",
          motion: "camera-only impact surge from the exact opening frame",
          audio_cue: "opening beat hit",
          continuity_note: "keep the exact plated dish identity from the first frame",
          change_from_previous: "opening frame lock",
          transition_to_next: "smash cut on the next accent",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "opening texture",
          conversion_role: "hook",
        },
        {
          shot_type: "low sweep pass",
          action: `Drop low and sweep across ${subjectName.toLowerCase()} texture so the same plated state feels hotter and more dimensional.`,
          camera: "fast low lateral sweep across the browned edge",
          lens: "28mm wide close",
          motion: "camera-only low sweep while the dish stays unchanged",
          audio_cue: "tight sync accent",
          continuity_note: "preserve the same plated geometry and ingredient layout",
          change_from_previous: "switch from the opening lock to a low wide sweep with a new path",
          transition_to_next: "graphic hard cut into the reset angle",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "texture proof",
          conversion_role: "stop-scroll proof",
        },
        {
          shot_type: "overhead graphic reset",
          action: `Reset overhead so the same ${subjectName.toLowerCase()} reads like a fresh graphic composition without changing the food story.`,
          camera: wantsBirdseye ? "disciplined overhead snap reframe" : "top-down reset across the plated center",
          lens: "50mm overhead clean",
          motion: "camera-only reset with disciplined continuity",
          audio_cue: "tight sync pulse",
          continuity_note: "keep the same plated dish and setting",
          change_from_previous: "jump from low sweep to top-down reset with a cleaner lens feel",
          transition_to_next: "hard cut into the first hand-driven beat",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "geometry reset",
          conversion_role: "shape clarity",
        },
        {
          shot_type: "motif ignition",
          action: `Begin ${primaryMotionMotif} from the same connection point while the dish stays ingredient-true.`,
          camera: "tight three-quarter hand entry",
          lens: "40mm close action lens",
          motion: "visible hand-driven motion with premium speed",
          audio_cue: "rising sync pulse",
          continuity_note: "keep dish scale and the plated state fully continuous",
          change_from_previous: "rotate into a three-quarter hand entry instead of another camera-only angle",
          transition_to_next: "speed-ramped cut into the follow-through",
          motion_role: "motif",
          sensory_goal: textureSignals[1] || "appetite contrast",
          conversion_role: "quality proof",
        },
        {
          shot_type: "compressed follow-through",
          action: `Stay on the same ${primaryMotionMotif} story but compress the frame so the texture feels denser and more premium.`,
          camera: "tight side compression on the same action path",
          lens: "85mm compressed close-up",
          motion: "same hand-driven motion with a stronger angle shift",
          audio_cue: "middle-beat escalation",
          continuity_note: "keep the same cause, same dish, and same plating",
          change_from_previous: "tighten into a compressed side follow instead of repeating the three-quarter angle",
          transition_to_next: "percussive cut into the insert beat",
          motion_role: "motif",
          sensory_goal: textureSignals[1] || "dense texture proof",
          conversion_role: "appetite momentum",
        },
        {
          shot_type: "near-subliminal insert",
          action: `Fire a short insert on the exact contact point so the same physical story feels sharper and more expensive.`,
          camera: "micro insert on the action contact point",
          lens: "110mm macro insert",
          motion: "small continuation of the same hand-driven motion",
          audio_cue: "micro accent hit",
          continuity_note: "keep the same connection point and same plated dish",
          change_from_previous: "switch from compressed follow-through to a near-subliminal insert macro",
          transition_to_next: "snap cut into the bite setup",
          motion_role: "motif",
          sensory_goal: "micro texture hit",
          conversion_role: "detail proof",
        },
        {
          shot_type: "mouth-only bite payoff",
          action: "Land a mouth-only bite payoff framed below the nose while keeping the dish dominant in frame.",
          camera: "tight mouth-only close-up with the dish still leading the frame",
          lens: "60mm intimate close",
          motion: "clean bite contact on the beat drop without losing dish identity",
          audio_cue: "beat drop on bite",
          continuity_note: "show no full face, eyes, or head",
          change_from_previous: "replace the insert with a human payoff while staying below the nose",
          transition_to_next: "hard cut into the final hero second",
          motion_role: "bite",
          sensory_goal: "human craveability payoff",
          conversion_role: "human proof",
        },
        {
          shot_type: "last-second hero resolve",
          action: `Resolve into a premium order-triggering hero hold for ${subjectName.toLowerCase()} for one final second only.`,
          camera: "clean centered final hero with minimal movement",
          lens: "55mm premium hero",
          motion: "minimal final settle only",
          audio_cue: "resolved hero tail",
          continuity_note: "return to the same plated dish and props for no more than one second",
          change_from_previous: "remove the human beat and land in a short clean hero resolve",
          transition_to_next: "",
          motion_role: "camera_only",
          sensory_goal: "final warmth, gloss, and craveability lock",
          conversion_role: businessObjective,
        },
      ]
    : [
        {
          shot_type: wantsBirdseye ? "overhead impact hook" : "texture-led impact hook",
          action: `Hook with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
          camera: wantsBirdseye ? "birdseye opening lock with a fast editorial lift" : "extreme macro hero angle with a fast editorial lift",
          lens: wantsBirdseye ? "45mm overhead clean" : "90mm macro",
          motion: "camera-only impact surge from the exact opening frame",
          audio_cue: "opening beat hit",
          continuity_note: "keep the exact plated dish identity from the first frame",
          change_from_previous: "opening frame lock",
          transition_to_next: "smash cut on the next accent",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "opening texture",
          conversion_role: "hook",
        },
        {
          shot_type: "low sweep pass",
          action: `Drop low and sweep across ${subjectName.toLowerCase()} texture so the same plated state feels hotter and more dimensional.`,
          camera: "fast low lateral sweep across the browned edge",
          lens: "28mm wide close",
          motion: "camera-only low sweep while the dish stays unchanged",
          audio_cue: "tight sync accent",
          continuity_note: "preserve the same plated geometry and ingredient layout",
          change_from_previous: "switch from the opening lock to a low wide sweep with a new path",
          transition_to_next: "graphic hard cut into the reset angle",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "texture proof",
          conversion_role: "stop-scroll proof",
        },
        {
          shot_type: "overhead graphic reset",
          action: `Reset overhead so the same ${subjectName.toLowerCase()} reads like a fresh graphic composition without changing the food story.`,
          camera: wantsBirdseye ? "disciplined overhead snap reframe" : "top-down reset across the plated center",
          lens: "50mm overhead clean",
          motion: "camera-only reset with disciplined continuity",
          audio_cue: "tight sync pulse",
          continuity_note: "keep the same plated dish and setting",
          change_from_previous: "jump from low sweep to top-down reset with a cleaner lens feel",
          transition_to_next: "hard cut into the first hand-driven beat",
          motion_role: "camera_only",
          sensory_goal: textureSignals[0] || "geometry reset",
          conversion_role: "shape clarity",
        },
        {
          shot_type: "motif ignition",
          action: `Begin ${primaryMotionMotif} from the same connection point while the dish stays ingredient-true.`,
          camera: "tight three-quarter hand entry",
          lens: "40mm close action lens",
          motion: "visible hand-driven motion with premium speed",
          audio_cue: "rising sync pulse",
          continuity_note: "keep dish scale and the plated state fully continuous",
          change_from_previous: "rotate into a three-quarter hand entry instead of another camera-only angle",
          transition_to_next: "speed-ramped cut into the follow-through",
          motion_role: "motif",
          sensory_goal: textureSignals[1] || "appetite contrast",
          conversion_role: "quality proof",
        },
        {
          shot_type: "compressed follow-through",
          action: `Stay on the same ${primaryMotionMotif} story but compress the frame so the texture feels denser and more premium.`,
          camera: "tight side compression on the same action path",
          lens: "85mm compressed close-up",
          motion: "same hand-driven motion with a stronger angle shift",
          audio_cue: "middle-beat escalation",
          continuity_note: "keep the same cause, same dish, and same plating",
          change_from_previous: "tighten into a compressed side follow instead of repeating the three-quarter angle",
          transition_to_next: "percussive cut into the insert beat",
          motion_role: "motif",
          sensory_goal: textureSignals[1] || "dense texture proof",
          conversion_role: "appetite momentum",
        },
        {
          shot_type: "near-subliminal insert",
          action: `Fire a short insert on the exact contact point so the same physical story feels sharper and more expensive.`,
          camera: "micro insert on the action contact point",
          lens: "110mm macro insert",
          motion: "small continuation of the same hand-driven motion",
          audio_cue: "micro accent hit",
          continuity_note: "keep the same connection point and same plated dish",
          change_from_previous: "switch from compressed follow-through to a near-subliminal insert macro",
          transition_to_next: "snap cut into the finishing proof beat",
          motion_role: "motif",
          sensory_goal: "micro texture hit",
          conversion_role: "detail proof",
        },
        {
          shot_type: "finishing proof beat",
          action: `Open the frame back up so the same ${subjectName.toLowerCase()} feels more dimensional and ready to order.`,
          camera: "wider close rise across crust and filling depth",
          lens: "26mm dynamic close",
          motion: "camera-led rise while the same action story completes",
          audio_cue: "last middle-beat swell",
          continuity_note: "keep the same plated dish and finish the same physical story",
          change_from_previous: "jump from insert macro to a wider rising reveal with more environment",
          transition_to_next: "hard cut into the final hero second",
          motion_role: "camera_only",
          sensory_goal: "final texture proof",
          conversion_role: "menu desire",
        },
        {
          shot_type: "last-second hero resolve",
          action: `Resolve into a premium order-triggering hero hold for ${subjectName.toLowerCase()} for one final second only.`,
          camera: "clean centered final hero with minimal movement",
          lens: "55mm premium hero",
          motion: "minimal final settle only",
          audio_cue: "resolved hero tail",
          continuity_note: "return to the same plated dish and props for no more than one second",
          change_from_previous: "remove the dynamic proof beat and land in a short clean hero resolve",
          transition_to_next: "",
          motion_role: "camera_only",
          sensory_goal: "final warmth, gloss, and craveability lock",
          conversion_role: businessObjective,
        },
      ];
  const slowBeatSpecs = [
    {
      shot_type: wantsBirdseye ? "overhead opening lock" : "texture-led opening lock",
      action: `Hook with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
      camera: wantsBirdseye ? "birdseye opening settle" : "tight macro opening settle",
      lens: wantsBirdseye ? "45mm overhead clean" : "65mm macro",
      motion: "camera-only settle from the exact opening frame",
      audio_cue: "opening accent",
      continuity_note: "keep the exact plated dish identity from the first frame",
      change_from_previous: "opening frame lock",
      transition_to_next: "clean cut into the lateral glide",
      motion_role: "camera_only",
      sensory_goal: textureSignals[0] || "opening texture",
      conversion_role: "hook",
    },
    {
      shot_type: "lateral surface glide",
      action: `Glide laterally across ${subjectName.toLowerCase()} so the warmth and gloss feel close and tactile.`,
      camera: "slow side glide across the plated surface",
      lens: "50mm close",
      motion: "camera-only lateral move while the dish stays unchanged",
      audio_cue: "soft sync accent",
      continuity_note: "preserve the same plated geometry and ingredient layout",
      change_from_previous: "move from the opening lock into a side glide with a different lens feel",
      transition_to_next: "soft match cut into the hand beat",
      motion_role: "camera_only",
      sensory_goal: textureSignals[0] || "surface warmth",
      conversion_role: "texture proof",
    },
    {
      shot_type: "motif reveal",
      action: `Begin ${primaryMotionMotif} while the same dish stays ingredient-true and calm.`,
      camera: "three-quarter hand entry with a measured forward creep",
      lens: "40mm close action lens",
      motion: "visible hand-driven motion with disciplined continuity",
      audio_cue: "gentle rise on contact",
      continuity_note: "keep dish scale and the plated state fully continuous",
      change_from_previous: "introduce hands and rotate into a calmer three-quarter angle",
      transition_to_next: "clean cut into the compression insert",
      motion_role: "motif",
      sensory_goal: textureSignals[1] || "warm interior contrast",
      conversion_role: "quality proof",
    },
    {
      shot_type: "detail compression insert",
      action: `Compress into the exact contact point so the same physical story feels richer without adding a new event.`,
      camera: "compressed side detail on the contact point",
      lens: "100mm macro",
      motion: "small continuation of the same hand-driven motion",
      audio_cue: "small sync accent",
      continuity_note: "keep the same connection point and same plated dish",
      change_from_previous: "tighten into a compressed insert instead of repeating the same hand angle",
      transition_to_next: "hard cut into the release reveal",
      motion_role: "motif",
      sensory_goal: "dense texture proof",
      conversion_role: "appetite momentum",
    },
    {
      shot_type: "premium release reveal",
      action: `Ease back into a richer plated view while the same motion story finishes and the dish stays believable.`,
      camera: "lower rise that reveals crust and filling depth",
      lens: "32mm wide close",
      motion: "camera-led rise with natural food settling",
      audio_cue: "warm swell",
      continuity_note: "keep the same plated dish and setting",
      change_from_previous: "move from compressed detail into a lower wider reveal",
      transition_to_next: "hard cut into the last-second hero",
      motion_role: "camera_only",
      sensory_goal: "warm reveal",
      conversion_role: "menu desire",
    },
    {
      shot_type: "last-second hero resolve",
      action: `Resolve into a premium order-triggering hero hold for ${subjectName.toLowerCase()} for one final second only.`,
      camera: "clean centered final hero with minimal movement",
      lens: "55mm premium hero",
      motion: "minimal final settle only",
      audio_cue: "resolved hero tail",
      continuity_note: "return to the same plated dish and props for no more than one second",
      change_from_previous: "remove the release motion and land in a short clean hero resolve",
      transition_to_next: "",
      motion_role: "camera_only",
      sensory_goal: "final warmth, gloss, and craveability lock",
      conversion_role: businessObjective,
    },
  ];
  const specs = highEnergy ? highBeatSpecs : slowBeatSpecs;
  const beats = specs.map((beat, index) => ({
    beat_id: `beat_${index + 1}`,
    start_sec: beatTimes[index],
    end_sec: beatTimes[index + 1],
    ...beat,
    ...buildBeatExecution({
      motionRole: beat.motion_role,
      primaryMotionMotif,
    }),
    state_anchor: stateAnchor,
  }));

  return {
    beats,
    overallEnergy: highEnergy ? "HIGH IMPACT" : "LOW AND CONTROLLED",
    transitionRules: {
      style: highEnergy
        ? "Mix hard cuts with select creative editorial transitions that make each shot change feel intentional."
        : "Use premium restrained cuts and selective elegant transitions that still make each shot feel clearly distinct.",
      pacing: highEnergy
        ? "Accelerate through the middle and reserve the final hero return for one second or less."
        : "Let each shot breathe while keeping the final hero return to one second or less.",
      forbidden: ["lazy dissolves", "morph transitions", "soft generic fades"],
    },
  };
}

function buildMockCreativeDirectorResponse(planningContext, overrides = {}) {
  const explicitWants = planningContext?.userIntentContract?.explicit_wants || [];
  const intentText = `${planningContext?.userIntentContract?.intent_summary || ""} ${explicitWants.join(" ")}`.toLowerCase();
  const subjectName =
    planningContext?.imageAnalysis?.subject_name ||
    planningContext?.imageAnalysis?.dish_type ||
    "Featured dish";
  const restaurantContext = planningContext?.restaurantContextSnapshot || {};
  const wantsBirdseye = /\bbirds?eye\b|\btop[- ]down\b/i.test(intentText);
  const wantsAsmr = /\basmr\b/i.test(intentText);
  const wantsSlow = /\bslow|slower|intimate|quiet|linger\b/i.test(intentText);
  const wantsFast = /\bfast|quick|punchy|rapid|addicting|engaging\b/i.test(intentText);
  const wantsBite =
    /\bbite\b/i.test(intentText) ||
    planningContext?.policyProfile?.bite_mouth_only ||
    planningContext?.policyProfile?.unidentifiable_diner_ok;
  const creativeMode =
    overrides.creativeMode ||
    planningContext?.selectedCreativeModeLabel ||
    (wantsAsmr ? "ASMR Texture" : "Punchy Fast");
  const pacing = wantsSlow && wantsAsmr
    ? "slow ASMR-led tactile pacing"
    : wantsSlow
      ? "slow tactile pacing"
      : wantsFast && wantsAsmr
        ? "quick ASMR-led premium pacing"
        : wantsFast
          ? "quick premium pacing"
          : "balanced premium pacing";
  const cameraLanguage = wantsBirdseye
    ? "Birdseye opening, tight macro cut-ins, and a controlled hero resolve."
    : "Tight macro opening, dynamic close tactile cut-ins, and a controlled hero resolve.";
  const biteHumanFraming = wantsBite
    ? "mouth-only bite framed below the nose"
    : null;
  const audioDirection = wantsSlow
    ? "Subtle tactile pulse with intimate sync accents and a warm final swell."
    : "Percussive bass hits with crisp transient accents, tight sync accents, and a clean beat drop into the payoff.";
  const styleLanguage = [
    wantsAsmr ? "ASMR-led tactile detail" : "premium commercial realism",
    restaurantContext?.brand_voice || "premium restaurant realism",
  ].join(", ");
  const primaryMotionMotif = selectPrimaryMotionMotif(planningContext);
  const businessObjective =
    planningContext?.priorAnswers?.business_objective || "Drive a restaurant action";
  const humanInteractionMode = wantsBite
    ? "mouth_only"
    : motifUsesNaturalCause(primaryMotionMotif)
      ? "none"
      : "hands_only";
  const visibleCauseRule =
    "Any moving food beat must show the hand, utensil, heat, or mouth cause driving it.";
  const beatPackage = buildMockBeatPackage({
    subjectName,
    primaryMotionMotif,
    wantsBirdseye,
    wantsSlow,
    wantsBite,
    businessObjective,
    imageAnalysis: planningContext?.imageAnalysis,
    restaurantContext,
  });
  const beats = beatPackage.beats;

  const wantsVisibleFace =
    /\bvisible face\b|\bidentifiable face\b/i.test(intentText) &&
    !/\bmouth only\b|\bnot identifiable\b|\bunidentifiable\b/i.test(intentText);
  const conflictingVisibility =
    /\bvisible face\b|\bidentifiable face\b/i.test(intentText) &&
    /\bmouth only\b|\bnot identifiable\b|\bunidentifiable\b/i.test(intentText);

  return {
    candidate_concepts: [
      {
        id: "concept_primary",
        label: `${creativeMode} Director's Cut`,
        summary: `${creativeMode} plan for ${restaurantContext.restaurant_name || "the restaurant"}: build a 9-second reel around ${subjectName.toLowerCase()} with disciplined continuity and specific camera beats.`,
        hook_strategy: `Lead with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
        pacing_profile: pacing,
        production_style: "premium commercial realism",
        platform_emphasis: "Instagram Reels and Facebook conversion",
        conversion_emphasis: businessObjective,
        sensory_emphasis: (planningContext?.imageAnalysis?.texture_signals || []).join(", "),
        why_this_concept: "It preserves the source image while giving Seedance exact cinematic direction.",
      },
      {
        id: "concept_alt_1",
        label: "Tactile Pivot",
        summary: `A more tactile variation around ${subjectName.toLowerCase()} with heavier texture emphasis.`,
        hook_strategy: `Lead with tactile detail from ${subjectName.toLowerCase()}.`,
        pacing_profile: wantsSlow ? "measured tactile" : "balanced premium",
        production_style: "macro realism",
        platform_emphasis: "save-worthy sensory appeal",
        conversion_emphasis: "craveability first",
        sensory_emphasis: (planningContext?.imageAnalysis?.texture_signals || []).join(", "),
        why_this_concept: "This alternate leans into texture without changing the dish.",
      },
    ],
    selected_concept: {
      id: "concept_primary",
      label: `${creativeMode} Director's Cut`,
      summary: `${creativeMode} plan for ${restaurantContext.restaurant_name || "the restaurant"}: build a 9-second reel around ${subjectName.toLowerCase()} with disciplined continuity and specific camera beats.`,
      hook_strategy: `Lead with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
      pacing_profile: pacing,
      production_style: "premium commercial realism",
      platform_emphasis: "Instagram Reels and Facebook conversion",
      conversion_emphasis: businessObjective,
      sensory_emphasis: (planningContext?.imageAnalysis?.texture_signals || []).join(", "),
      why_this_concept: "It preserves the source image while giving Seedance exact cinematic direction.",
    },
    constraint_audit: explicitWants.length
      ? explicitWants.slice(0, 3).map((instruction) => ({
          instruction,
          status: conflictingVisibility ? "translated" : "preserved",
          reason: conflictingVisibility
            ? "The planner needs clarification before committing to a face-visibility direction."
            : "The planner preserved the instruction in the canon.",
        }))
      : [
          {
            instruction: "Use the first-frame image as the opening frame.",
            status: "preserved",
            reason: "The canon locks the provided source image as the opening frame.",
          },
        ],
    needs_clarification: conflictingVisibility,
    clarification_reason: conflictingVisibility
      ? "The current direction asks for both a visible identifiable face and a mouth-only or otherwise not-identifiable bite moment."
      : null,
    seedance_planning_canon: {
      compiler_version: TEST_SEEDANCE_COMPILER_VERSION,
      planner_version: TEST_SEEDANCE_PLANNER_VERSION,
      clip_mode: "single_clip_image_to_video",
      first_frame_binding:
        "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.",
      optimization_policy: /dm|order|orders|direct/i.test(businessObjective)
        ? "user-intent-first creative direction with a direct-response conversion lock"
        : "user-intent-first creative direction with disciplined conversion pacing",
      creative_mode: creativeMode,
      restaurant_context:
        restaurantContext.summary ||
        `${restaurantContext.restaurant_name || "The restaurant"} context unavailable.`,
      subject: {
        name: subjectName,
        dish_type: planningContext?.imageAnalysis?.dish_type || subjectName,
        plating_style: planningContext?.imageAnalysis?.plating_style || "restaurant plating",
        restaurant_name: restaurantContext.restaurant_name || null,
      },
      continuity_locks: [
        `Keep the same ${subjectName.toLowerCase()}, ingredients, plating family, and restaurant setting continuous from the first frame through the finish.`,
      ],
      realism_locks: [
        "Keep all food movement physically plausible and ingredient-true.",
      ],
      action_arc: {
        summary: `${creativeMode} plan for ${restaurantContext.restaurant_name || "the restaurant"}: make a 9-second video around ${subjectName.toLowerCase()} with ${pacing}.`,
        hook: `Open on ${subjectName.toLowerCase()} already locked to the first frame and immediately appetizing.`,
        pacing,
        goal: businessObjective,
        bite_human_framing: biteHumanFraming,
        realism_lock: "live-action restaurant realism with physically plausible food motion",
        end_state_requirement: wantsBite
          ? `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold immediately after the mouth-only bite lands, with the hero return lasting no more than one second.`
          : `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold lasting no more than one second.`,
      },
      camera_language: cameraLanguage,
      style_language: styleLanguage,
      production_target:
        "billion-dollar restaurant commercial realism, intentional cinematic framing, precise sensory detail, and addictive pacing",
      expansion_policy:
        "Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting.",
      trend_informed_staging: buildMockTrendTranslation(
        planningContext?.trendSnapshot?.patterns || []
      ),
      audio_direction: audioDirection,
      concept:
        "Open on the exact first frame, drive one coherent physical story through clearly distinct shots, then land a short premium resolve.",
      overall_energy: beatPackage.overallEnergy,
      transition_rules: beatPackage.transitionRules,
      primary_motion_motif: primaryMotionMotif,
      human_interaction_mode: humanInteractionMode,
      visible_cause_rule: visibleCauseRule,
      hero_return_max_sec: 1.0,
      beats: conflictingVisibility ? [] : beats,
      end_state: wantsBite
        ? `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold immediately after the mouth-only bite lands, with the hero return lasting no more than one second.`
        : `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold lasting no more than one second.`,
      hard_locks: [
        "No readable text, letters, numbers, logos, menus, packaging labels, subtitles, captions, or UI.",
        wantsVisibleFace
          ? "Keep any diner presence natural and restaurant-real."
          : "No visible faces, eyes, or full heads. Frame any bite below the nose.",
      ],
      constraint_audit: explicitWants.length
        ? explicitWants.slice(0, 3).map((instruction) => ({
            instruction,
            status: conflictingVisibility ? "translated" : "preserved",
            reason: conflictingVisibility
              ? "The planner needs clarification before committing to a face-visibility direction."
              : "The planner preserved the instruction in the canon.",
          }))
        : [],
      needs_clarification: conflictingVisibility,
      clarification_reason: conflictingVisibility
        ? "The current direction asks for both a visible identifiable face and a mouth-only or otherwise not-identifiable bite moment."
        : null,
    },
    ...overrides,
  };
}

async function buildCreativePackageWithMockPlanner(input, overrides = {}) {
  return buildCreativePackage({
    ...input,
    plannerCompletionFn: async ({ planningContext }) =>
      JSON.stringify(buildMockCreativeDirectorResponse(planningContext, overrides)),
  });
}

test("buildRestaurantContextSnapshot pulls menu, brand, and channel context into a reusable summary", () => {
  const snapshot = buildRestaurantContextSnapshot({
    project: { id: "project-1", restaurant_id: "restaurant-1" },
    restaurant: {
      id: "restaurant-1",
      name: "Birria House",
      existing_website_url: "https://birria.example",
      website_slug: "birria-house",
      ordering_site_type: "clover",
      scraped_brand_data: {
        cuisineType: "Mexican",
        brandVoice: "bold and craveable",
        atmosphere: "fast casual",
      },
    },
    menuCache: {
      menu_data: {
        menus: [
          {
            groups: [
              {
                name: "Tacos",
                items: [
                  { name: "Birria Taco", description: "Braised beef taco" },
                  { name: "Quesabirria", description: "Crispy cheese taco" },
                ],
              },
            ],
          },
        ],
      },
    },
    brandLogo: {
      brand_logo_status: "ready",
      brand_logo_url: "https://cdn.example/logo.png",
    },
    channelConnections: {
      instagram: true,
      facebook: false,
    },
  });

  assert.equal(snapshot.restaurant_name, "Birria House");
  assert.equal(snapshot.cuisine_type, "Mexican");
  assert.equal(snapshot.menu_highlights.length, 2);
  assert.match(snapshot.summary, /Birria Taco/);
  assert.match(snapshot.summary, /Instagram connected/i);
});

test("analyzeStudioImage uses low reasoning for GPT-5.4 Mini vision requests", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];

  global.fetch = async (url, init) => {
    requests.push({
      url,
      method: init?.method,
      headers: init?.headers,
      body: JSON.parse(String(init?.body || "{}")),
    });

    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                subject_name: "Birria taco",
                dish_type: "Birria taco",
                cuisine_clues: ["Mexican"],
                texture_signals: ["glossy braised meat"],
                plausible_motion_moments: ["consomme dip"],
                plating_style: "street-food close-up",
                visual_risks: [],
                confidence: 0.91,
                summary: "Birria taco close-up",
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
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    const analysis = await analyzeStudioImage({
      imageUrl: "https://cdn.example/birria.png",
      restaurantContext: {
        summary: "Birria House is a Mexican restaurant focused on direct orders.",
      },
    });

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "POST");
    assert.equal(requests[0].body.model, "openai/gpt-5.4-mini");
    assert.deepEqual(requests[0].body.reasoning, {
      effort: "low",
    });
    assert.equal("temperature" in requests[0].body, false);
    assert.equal(analysis.dish_type, "Birria taco");
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("analyzeStudioImage preserves temperature-based requests for non-GPT-5.4 Mini models", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                subject_name: "Birria taco",
                dish_type: "Birria taco",
                cuisine_clues: ["Mexican"],
                texture_signals: ["glossy braised meat"],
                plausible_motion_moments: ["consomme dip"],
                plating_style: "street-food close-up",
                visual_risks: [],
                confidence: 0.91,
                summary: "Birria taco close-up",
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
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-4.1-mini";

  try {
    await analyzeStudioImage({
      imageUrl: "https://cdn.example/birria.png",
      restaurantContext: {
        summary: "Birria House is a Mexican restaurant focused on direct orders.",
      },
    });

    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, "openai/gpt-4.1-mini");
    assert.equal(requests[0].temperature, 0.1);
    assert.equal("reasoning" in requests[0], false);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("analyzeStudioImage accepts OpenRouter text parts that use output_text content blocks", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;

  global.fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({
                    subject_name: "Birria taco",
                    dish_type: "Birria taco",
                    cuisine_clues: ["Mexican"],
                    texture_signals: ["glossy braised meat"],
                    plausible_motion_moments: ["consomme dip"],
                    plating_style: "street-food close-up",
                    visual_risks: [],
                    confidence: 0.91,
                    summary: "Birria taco close-up",
                  }),
                },
              ],
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    const analysis = await analyzeStudioImage({
      imageUrl: "https://cdn.example/birria.png",
      restaurantContext: {
        summary: "Birria House is a Mexican restaurant focused on direct orders.",
      },
    });

    assert.equal(analysis.dish_type, "Birria taco");
    assert.equal(analysis.summary, "Birria taco close-up");
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("analyzeStudioImage accepts OpenRouter output_text fields on the assistant message", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;

  global.fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              output_text: JSON.stringify({
                subject_name: "Birria taco",
                dish_type: "Birria taco",
                cuisine_clues: ["Mexican"],
                texture_signals: ["glossy braised meat"],
                plausible_motion_moments: ["consomme dip"],
                plating_style: "street-food close-up",
                visual_risks: [],
                confidence: 0.91,
                summary: "Birria taco close-up",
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

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    const analysis = await analyzeStudioImage({
      imageUrl: "https://cdn.example/birria.png",
      restaurantContext: {
        summary: "Birria House is a Mexican restaurant focused on direct orders.",
      },
    });

    assert.equal(analysis.dish_type, "Birria taco");
    assert.equal(analysis.summary, "Birria taco close-up");
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("analyzeStudioImage logs payload diagnostics when OpenRouter returns empty content", async () => {
  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const capturedErrors = [];

  console.error = (...args) => {
    capturedErrors.push(args);
  };

  global.fetch = async () =>
    new Response(
      JSON.stringify({
        id: "chatcmpl-test",
        model: "openai/gpt-5.4-mini",
        choices: [
          {
            finish_reason: "stop",
            message: {
              role: "assistant",
              content: [],
            },
          },
        ],
        usage: {
          prompt_tokens: 42,
          completion_tokens: 0,
          total_tokens: 42,
        },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    await assert.rejects(
      () =>
        analyzeStudioImage({
          imageUrl: "https://cdn.example/birria.png",
          restaurantContext: {
            summary:
              "Birria House is a Mexican restaurant focused on direct orders.",
          },
        }),
      /Studio agent vision analysis returned an empty response/
    );

    assert.equal(capturedErrors.length, 1);
    assert.equal(capturedErrors[0][0], "Studio agent vision empty response");
    assert.equal(capturedErrors[0][1].response_id, "chatcmpl-test");
    assert.equal(capturedErrors[0][1].message_content_type, "array");
    assert.deepEqual(capturedErrors[0][1].message_content_part_types, []);
    assert.equal(capturedErrors[0][1].usage.total_tokens, 42);
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("fetchTrendSignals uses cache keys and degrades explicitly when live lookup fails", async () => {
  const imageAnalysis = createImageAnalysis();
  const cache = new Map();
  const cacheAdapter = {
    async get(key) {
      return cache.get(key) || null;
    },
    async set(entry) {
      cache.set(entry.cache_key, entry);
    },
  };

  const result = await fetchTrendSignals({
    imageAnalysis,
    selectedCreativeMode: "Trend-Chasing",
    locale: "en-US",
    cacheAdapter,
    liveLookupFn: async () => {
      throw new Error("service unavailable");
    },
  });

  assert.equal(
    result.cache_key,
    buildTrendCacheKey({
      cuisineKey: "Mexican",
      dishKey: "Birria taco",
      creativeMode: "Trend-Chasing",
      locale: "en-US",
    })
  );
  assert.equal(result.retrieval_mode, "degraded");
  assert.equal(
    result.notes.some((note) => note.includes("proceeding with the internal playbook only")),
    true
  );

  const cached = await fetchTrendSignals({
    imageAnalysis,
    selectedCreativeMode: "Trend-Chasing",
    locale: "en-US",
    cacheAdapter,
  });

  assert.equal(cached.cached, true);
  assert.equal(cached.retrieval_mode, "degraded");
});

test("buildCreativePackage compiles a Seedance canon that preserves specific user direction without leaking intent scaffolding", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:punchy_fast:en-us",
    retrieval_mode: "cache_only",
    signals: ["rapid hook in under one second", "tight macro angle changes"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: "Punchy Fast",
  });

  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        creative_mode: "ASMR Texture",
        business_objective: "Highlight the falafel pita",
        creative_refinement:
          "Birdseye ASMR assembly and then a quick camera pan into a person taking a bite, no full face shown, not identifiable, mouth only.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
  });

  assert.equal(creativePackage.ready_to_generate, true);
  assert.equal(creativePackage.schema_version, "settro.studio.director.v2");
  assert.equal(
    creativePackage.seedance_planning_canon.compiler_version,
    TEST_SEEDANCE_COMPILER_VERSION
  );
  assert.equal(
    creativePackage.generation_package.compiler_version,
    TEST_SEEDANCE_COMPILER_VERSION
  );
  assert.equal(
    creativePackage.generation_package.planner_version,
    TEST_SEEDANCE_PLANNER_VERSION
  );
  assert.equal(
    creativePackage.generation_package.render_strategy,
    "agentic_production_brief"
  );
  assert.match(creativePackage.user_intent_contract.intent_summary, /birdseye/i);
  assert.equal(creativePackage.policy_profile.faces_allowed, false);
  assert.equal(creativePackage.policy_profile.unidentifiable_diner_ok, true);
  assert.match(
    creativePackage.seedance_planning_canon.direction_fields.camera_preference,
    /birdseye/i
  );
  assert.match(
    creativePackage.seedance_planning_canon.direction_fields.bite_human_framing,
    /mouth/i
  );
  assert.match(
    creativePackage.seedance_planning_canon.hard_locks.join(" "),
    /not identifiable/i
  );
  assert.doesNotMatch(
    creativePackage.seedance_planning_canon.hard_locks.join(" "),
    /unidentifiable/i
  );
  const promptText = getMainPrompt(creativePackage);
  assert.match(promptText, /birdseye/i);
  assert.match(promptText, /mouth/i);
  assert.match(promptText, /not identifiable/i);
  assertLegacySeedancePrompt(promptText);
  assert.doesNotMatch(
    promptText,
    /unidentifiable/i
  );
  assertPromptBeatMapMatchesShotPlan(creativePackage);
  assert.match(
    creativePackage.generation_package.negative_constraints.join(" "),
    /below the nose/i
  );
  assert.doesNotMatch(
    promptText,
    /Honor this explicit user direction|Trend prior to use softly|Performance prior to use softly/i
  );
});

test("buildCreativePackage adds a generic mouth-only bite framing guardrail without injecting hardcoded style patterns", async () => {
  const imageAnalysis = createImageAnalysis({
    subject_name: "Falafel pita sandwich",
    dish_type: "Falafel pita sandwich",
    texture_signals: ["crisp fried exterior", "soft pita"],
    plausible_motion_moments: ["assembly", "bite payoff"],
  });
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "middle-eastern:falafel-pita:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off", "clean reveal motion"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });

  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
        creative_refinement:
          "Show the sandwich assembly and then a diner taking a bite.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
  });

  const negativeConstraints = creativePackage.generation_package.negative_constraints.join(" ");

  assert.equal(creativePackage.ready_to_generate, true);
  assert.equal(
    creativePackage.generation_package.render_strategy,
    "agentic_production_brief"
  );
  assert.match(negativeConstraints, /below the nose/i);
  assert.match(negativeConstraints, /mouth/i);
  assert.equal(creativePackage.seedance_planning_canon.needs_clarification, false);
  assert.match(
    creativePackage.seedance_planning_canon.direction_fields.bite_human_framing,
    /mouth/i
  );
  const promptText = getMainPrompt(creativePackage);
  assertLegacySeedancePrompt(promptText);
  assertPromptBeatMapMatchesShotPlan(creativePackage);
  assert.match(promptText, /Creative refinement note:/i);
  assert.match(promptText, /taking a bite/i);
  assert.doesNotMatch(promptText, /Creative mode:/i);
  assert.match(promptText, /Beat map:/i);
});

test("buildCreativePackage lets freeform direction override conflicting preset chips", async () => {
  const imageAnalysis = createImageAnalysis({
    subject_name: "Falafel pita sandwich",
    dish_type: "Falafel pita sandwich",
    texture_signals: ["crisp fried exterior", "soft pita"],
    plausible_motion_moments: ["assembly", "bite payoff"],
  });
  const restaurantContext = createRestaurantContextSnapshot({
    restaurant_name: "Big Chungus Diner",
    menu_highlights: [
      {
        name: "Falafel Pita",
        description: "Falafel, pita, salad, tahini",
        category: "Sandwiches",
      },
    ],
    summary:
      "Big Chungus Diner is a lebanese/middle eastern restaurant with a warm, authentic brand voice. Menu highlights: Falafel Pita. Instagram + Facebook connected.",
  });
  const trendSignals = {
    cache_key: "middle-eastern:falafel-pita:asmr_texture:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off", "clean reveal motion"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: "Punchy Fast",
  });

  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        creative_mode: "Punchy Fast",
        business_objective: "Highlight the falafel pita",
        creative_refinement:
          "Actually make it slower, more intimate, and ASMR-led with a birdseye assembly before the bite.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
  });

  assert.match(creativePackage.user_intent_contract.intent_summary, /slower/i);
  assert.equal(
    creativePackage.seedance_planning_canon.direction_fields.pacing,
    "slow ASMR-led tactile pacing"
  );
  assert.match(
    creativePackage.seedance_planning_canon.direction_fields.camera_preference,
    /birdseye/i
  );
  assert.match(
    creativePackage.seedance_planning_canon.style.visual_finish,
    /asmr/i
  );
  assert.match(creativePackage.generation_package.main_prompt, /birdseye/i);
  assert.match(creativePackage.generation_package.main_prompt, /slow|slower/i);
  assert.match(creativePackage.generation_package.main_prompt, /asmr/i);
  assert.doesNotMatch(creativePackage.generation_package.main_prompt, /fast-cut hype/i);
});

test("buildCreativePackage renders simple one-arc requests as the restored prose Seedance prompt", async () => {
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
      },
    },
    restaurantContextSnapshot: createRestaurantContextSnapshot(),
    imageAnalysis: createImageAnalysis({
      plausible_motion_moments: ["consomme dip"],
    }),
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["hero plate lock-off"],
      notes: [],
    },
    rankedStrategies: rankCreativePlaybookStrategies({
      imageAnalysis: createImageAnalysis({
        plausible_motion_moments: ["consomme dip"],
      }),
      trendSignals: {
        signals: ["hero plate lock-off"],
        notes: [],
      },
      selectedCreativeMode: null,
    }),
  });

  assert.equal(
    creativePackage.generation_package.render_strategy,
    "agentic_production_brief"
  );
  assert.equal(creativePackage.seedance_planning_canon.beats.length >= 5, true);
  const promptText = getMainPrompt(creativePackage);
  assertLegacySeedancePrompt(promptText);
  assert.doesNotMatch(promptText, /Restaurant context:/i);
  assertPromptBeatMapMatchesShotPlan(creativePackage);
});

test("buildCreativePackage compiles simple Studio Agent requests into the restored Seedance prose prompt", async () => {
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
      },
    },
    restaurantContextSnapshot: createRestaurantContextSnapshot(),
    imageAnalysis: createImageAnalysis({
      subject_name: "Falafel pita sandwich",
      dish_type: "Falafel pita sandwich",
      texture_signals: ["crisp fried exterior", "soft pita"],
      plausible_motion_moments: ["assembly", "bite payoff"],
    }),
    trendSignals: {
      cache_key: "middle-eastern:falafel-pita:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["hero plate lock-off", "clean reveal motion"],
      notes: [],
    },
    rankedStrategies: rankCreativePlaybookStrategies({
      imageAnalysis: createImageAnalysis({
        subject_name: "Falafel pita sandwich",
        dish_type: "Falafel pita sandwich",
        texture_signals: ["crisp fried exterior", "soft pita"],
        plausible_motion_moments: ["assembly", "bite payoff"],
      }),
      trendSignals: {
        signals: ["hero plate lock-off", "clean reveal motion"],
        notes: [],
      },
      selectedCreativeMode: null,
    }),
  });

  assert.equal(
    creativePackage.generation_package.render_strategy,
    "agentic_production_brief"
  );
  assert.equal(creativePackage.seedance_planning_canon.beats.length >= 5, true);
  const promptText = getMainPrompt(creativePackage);
  assertLegacySeedancePrompt(promptText);
  assert.doesNotMatch(promptText, /Restaurant context:/i);
  assertPromptBeatMapMatchesShotPlan(creativePackage);
});

test("buildCreativePackage derives legacy beat-map timings from the restored shot-plan semantics", async () => {
  const imageAnalysis = createImageAnalysis({
    subject_name: "Falafel pita sandwich",
    dish_type: "Falafel pita sandwich",
    texture_signals: ["crisp fried exterior", "soft pita"],
    plausible_motion_moments: ["assembly", "bite payoff"],
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
        creative_refinement:
          "Birdseye ASMR assembly, then a quick camera pan into a mouth-only bite, then finish on the hero.",
      },
    },
    restaurantContextSnapshot: createRestaurantContextSnapshot(),
    imageAnalysis,
    trendSignals: {
      cache_key: "middle-eastern:falafel-pita:asmr_texture:en-us",
      retrieval_mode: "cache_only",
      signals: ["clean reveal motion"],
      notes: [],
    },
    rankedStrategies: rankCreativePlaybookStrategies({
      imageAnalysis,
      trendSignals: {
        signals: ["clean reveal motion"],
        notes: [],
      },
      selectedCreativeMode: "ASMR Texture",
    }),
  }, {
    creativeMode: "ASMR Texture",
  });

  const canonBeats = creativePackage.seedance_planning_canon.beats;

  assert.equal(
    creativePackage.generation_package.render_strategy,
    "agentic_production_brief"
  );
  assert.equal(canonBeats.length >= 6, true);
  const promptText = getMainPrompt(creativePackage);
  assertLegacySeedancePrompt(promptText);
  assert.match(promptText, /0\.0-1\.3s:/i);
  assert.match(promptText, /7\.2-9\.0s:/i);
  assertPromptBeatMapMatchesShotPlan(creativePackage);
});

test("buildCreativePackage dedupes repeated user wording before compiling the final prompt", async () => {
  const repeatedDirection =
    "Actually switch to a slower birdseye ASMR assembly with a quiet bite payoff.";
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        creative_refinement: repeatedDirection,
      },
    },
    restaurantContextSnapshot: createRestaurantContextSnapshot(),
    imageAnalysis: createImageAnalysis(),
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["hero plate lock-off"],
      notes: [],
    },
    rankedStrategies: rankCreativePlaybookStrategies({
      imageAnalysis: createImageAnalysis(),
      trendSignals: {
        signals: ["hero plate lock-off"],
        notes: [],
      },
      selectedCreativeMode: null,
    }),
    recentMessages: [
      { role: "user", content: repeatedDirection },
      { role: "assistant", content: "I can steer it either way." },
      { role: "user", content: repeatedDirection },
    ],
  });

  assert.equal(
    countMatches(creativePackage.user_intent_contract.explicit_wants.join(" "), /quiet bite payoff/gi),
    1
  );
  assert.doesNotMatch(
    creativePackage.generation_package.main_prompt,
    /Honor this explicit user direction|Trend prior to use softly|Performance prior to use softly/i
  );
});

test("buildCreativePackage adds memory and capability context while keeping legacy generation fields derived", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:surprise_me:en-us",
    retrieval_mode: "degraded",
    signals: ["hero plate lock-off"],
    notes: ["Live trend lookup failed; proceeding with the internal playbook only."],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });

  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Bring in dine-in visitors",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    projectHistory: [
      {
        project_id: "old-project-1",
        title: "Birria Crunch",
        concept_summary: "Crunch-forward taco hero.",
        selected_creative_mode: "ASMR Texture",
        status: "published",
        publication_outcomes: [{ channel: "instagram", status: "succeeded" }],
      },
    ],
    performancePriors: [
      {
        kind: "project_history",
        signal: "Recent successful reels leaned into crisp texture close-ups.",
        confidence: "medium",
      },
    ],
  });

  assert.equal(creativePackage.capability_flags.performance_data_available, true);
  assert.equal(creativePackage.capability_flags.trend_research_available, true);
  assert.equal(creativePackage.capability_flags.meta_insights_available, false);
  assert.equal(creativePackage.project_memory.prior_projects.length, 1);
  assert.equal(
    creativePackage.project_memory.prior_projects[0].selected_concept_id,
    null
  );
  assert.equal(creativePackage.performance_priors.length, 1);
  assert.deepEqual(creativePackage.performance_priors[0].source_project_ids, []);
  assert.equal(creativePackage.trend_snapshot.source, "internal");
  assert.equal(creativePackage.trend_snapshot.research_used, true);
  assert.match(
    creativePackage.capability_notes.join(" "),
    /Meta performance enrichment is unavailable in this pass/i
  );
  assert.equal(
    creativePackage.seedance_planning_canon.compiler_version,
    TEST_SEEDANCE_COMPILER_VERSION
  );
  assert.equal(typeof creativePackage.concept_summary, "string");
  assert.equal(typeof creativePackage.seedance_prompt, "string");
  assert.equal(creativePackage.seedance_prompt.length > 0, true);
});

test("buildCreativePackage derives structured performance priors from project history when no direct priors are supplied", async () => {
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
      },
    },
    restaurantContextSnapshot: createRestaurantContextSnapshot(),
    imageAnalysis: createImageAnalysis(),
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["hero plate lock-off"],
      notes: [],
    },
    rankedStrategies: rankCreativePlaybookStrategies({
      imageAnalysis: createImageAnalysis(),
      trendSignals: {
        signals: ["hero plate lock-off"],
        notes: [],
      },
      selectedCreativeMode: null,
    }),
    projectHistory: [
      {
        project_id: "project-old-1",
        title: "Birria Crunch",
        prompt_title: "Birria Crunch",
        concept_summary: "Crunch-forward taco hero with a direct-order finish.",
        selected_concept_id: "concept_primary",
        selected_concept_label: "Crunch Director's Cut",
        selected_creative_mode: "ASMR Texture",
        status: "published",
        updated_at: "2026-04-05T14:10:00.000Z",
        last_generation_status: "succeeded",
        last_generation_completed_at: "2026-04-05T14:12:00.000Z",
        publication_outcomes: [
          { channel: "instagram", status: "succeeded" },
          { channel: "facebook", status: "succeeded" },
        ],
      },
    ],
  });

  assert.equal(creativePackage.capability_flags.performance_data_available, true);
  assert.equal(creativePackage.performance_priors.length >= 1, true);
  assert.deepEqual(
    creativePackage.performance_priors[0].source_project_ids,
    ["project-old-1"]
  );
});

test("planConversation no longer requires the old staged questionnaire to become ready", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals: {
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    selectedCreativeMode: null,
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {},
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    rankedStrategies,
  });

  const turn = await planConversation({
    creativePackage,
    imageAnalysis,
    restaurantContextSnapshot: restaurantContext,
    rankedStrategies,
    completionFn: async (input) => {
      assert.equal(input.creativePackage.selected_concept != null, true);
      return {
        content:
          "I’d lead with a crisp texture hook and a premium hero finish. If you want, I can skew it more tactile or more cinematic before I generate.",
        chips: ["Make it more tactile", "Make it more cinematic"],
        question_key: "creative_refinement",
        needs_clarification: false,
        approval_state: "ready",
        intent_summary: "Premium texture-led taco hero",
      };
    },
  });

  assert.equal(turn.ready_to_generate, true);
  assert.equal(turn.assistant_message.action_id, "generate");
  assert.equal(turn.assistant_message.question_id, "creative_refinement");
});

test("planConversation sends warm grade-5 owner-friendly prompt instructions and plan facts", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals: {
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    selectedCreativeMode: null,
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        creative_refinement: "Make it faster. Not asmr.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    rankedStrategies,
  });

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                content:
                  "This one should feel fast and fun. The music would be upbeat and easy to enjoy. It would start with the best look at the taco right away. Then it would move through the melty and crispy parts. It would end on one strong final shot that makes people want to order.",
                chips: ["Make it faster", "More cheese"],
                question_key: "creative_refinement",
                needs_clarification: false,
                approval_state: "ready",
                intent_summary: "Fast upbeat taco reel",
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
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    await planConversation({
      creativePackage,
      imageAnalysis,
      restaurantContextSnapshot: restaurantContext,
      rankedStrategies,
    });

    assert.equal(requests.length, 1);
    const systemPrompt = requests[0].messages[0].content[0].text;
    const userPrompt = requests[0].messages[1].content[0].text;

    assert.match(
      systemPrompt,
      /busy restaurant owner, not a creative director, editor, or marketer/i
    );
    assert.match(systemPrompt, /grade 5 reading level/i);
    assert.match(systemPrompt, /do not say terms like beat map/i);
    assert.match(
      systemPrompt,
      /tell the owner the pace, the music feel, what they will see first, what happens next, and how it ends/i
    );
    assert.match(userPrompt, /Owner-facing plan facts to explain:/i);
    assert.match(userPrompt, /"pace_or_energy":/i);
    assert.match(userPrompt, /"music_feel":/i);
    assert.match(userPrompt, /"opening_moment":/i);
    assert.match(userPrompt, /"ending_moment":/i);
    assert.match(userPrompt, /Good content example:/i);
    assert.match(userPrompt, /Bad content example:/i);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("planConversation uses low reasoning for GPT-5.4 Mini planner requests", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals: {
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    selectedCreativeMode: null,
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {},
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    rankedStrategies,
  });

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                content:
                  "I’d lead with a crisp texture hook and a premium hero finish. If you want, I can skew it more tactile or more cinematic before I generate.",
                chips: ["Make it more tactile", "Make it more cinematic"],
                question_key: "creative_refinement",
                needs_clarification: false,
                approval_state: "ready",
                intent_summary: "Premium texture-led taco hero",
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
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    const turn = await planConversation({
      creativePackage,
      imageAnalysis,
      restaurantContextSnapshot: restaurantContext,
      rankedStrategies,
    });

    assert.equal(turn.ready_to_generate, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, "openai/gpt-5.4-mini");
    assert.deepEqual(requests[0].reasoning, {
      effort: "low",
    });
    assert.equal("temperature" in requests[0], false);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("planConversation logs payload diagnostics when the planner returns empty content", async () => {
  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const capturedErrors = [];
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals: {
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    selectedCreativeMode: null,
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {},
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    rankedStrategies,
  });

  console.error = (...args) => {
    capturedErrors.push(args);
  };

  global.fetch = async () =>
    new Response(
      JSON.stringify({
        id: "chatcmpl-planner-test",
        model: "openai/gpt-5.4-mini",
        choices: [
          {
            finish_reason: "stop",
            message: {
              role: "assistant",
              content: [],
            },
          },
        ],
        usage: {
          prompt_tokens: 84,
          completion_tokens: 0,
          total_tokens: 84,
        },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    await assert.rejects(
      () =>
        planConversation({
          creativePackage,
          imageAnalysis,
          restaurantContextSnapshot: restaurantContext,
          rankedStrategies,
        }),
      /Studio agent planner returned an empty response/
    );

    assert.equal(capturedErrors.length, 1);
    assert.equal(capturedErrors[0][0], "Studio agent planner empty response");
    assert.equal(capturedErrors[0][1].response_id, "chatcmpl-planner-test");
    assert.equal(capturedErrors[0][1].message_content_type, "array");
    assert.deepEqual(capturedErrors[0][1].message_content_part_types, []);
    assert.equal(capturedErrors[0][1].usage.total_tokens, 84);
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("planConversation asks for clarification only when user instructions materially conflict", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals: {
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    selectedCreativeMode: null,
  });
  const creativePackage = await buildCreativePackageWithMockPlanner({
    existingCreativePackage: {
      question_answers: {
        creative_refinement:
          "Show a full visible face taking a bite, but also keep the diner mouth-only and not identifiable.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals: {
      cache_key: "mexican:taco:surprise_me:en-us",
      retrieval_mode: "cache_only",
      signals: ["scroll-stopping first half-second"],
      notes: [],
    },
    rankedStrategies,
  });

  assert.equal(creativePackage.ready_to_generate, false);
  assert.equal(creativePackage.generation_package, null);
  assert.equal(creativePackage.seedance_planning_canon.needs_clarification, true);

  const turn = await planConversation({
    creativePackage,
    imageAnalysis,
    restaurantContextSnapshot: restaurantContext,
    rankedStrategies,
    completionFn: async () => ({
      content: "I can take this in one strong direction.",
      chips: ["Keep it premium"],
      question_key: "creative_refinement",
      needs_clarification: false,
      approval_state: "ready",
      intent_summary: "Conflicting face guidance",
    }),
  });

  assert.equal(turn.ready_to_generate, false);
  assert.equal(turn.assistant_message.action_id, null);
  assert.equal(
    turn.assistant_message.metadata?.needs_clarification,
    true
  );
  assert.match(
    turn.assistant_message.content,
    /visible identifiable face/i
  );
  assert.match(turn.assistant_message.content, /not-identifiable|not identifiable/i);
});

test("buildSeedancePrompt derives from the structured generation package without duplicate generic beats", () => {
  const prompt = buildSeedancePrompt({
    generationPackage: {
      main_prompt:
        "Open on a birdseye falafel pita assembly, then pan into a not-identifiable mouth-only bite payoff before settling on the sandwich hero.",
      negative_constraints: [
        "No readable text or packaging labels.",
        "No full face or visible eyes.",
      ],
      continuity_constraints: [
        "Keep the same falafel pita, ingredients, and restaurant context throughout.",
      ],
    },
  });

  assert.match(prompt, /birdseye/i);
  assert.match(prompt, /mouth-only bite/i);
  assert.doesNotMatch(prompt, /Honor this explicit user direction|Trend prior to use softly|Performance prior to use softly/i);
});

test("buildCreativePackage upgrades Studio Agent output to the agentic planner/compiler contract", async () => {
  const imageAnalysis = createImageAnalysis({
    subject_name: "Falafel pita sandwich",
    dish_type: "Falafel pita sandwich",
  });
  const restaurantContext = createRestaurantContextSnapshot({
    restaurant_name: "Big Chungus Diner",
    cuisine_type: "Lebanese",
    brand_voice: "Warm, authentic, and community-focused",
    atmosphere: "Cozy, welcoming, and spacious with a focus on warm hospitality",
  });
  const trendSignals = {
    cache_key: "middle-eastern:falafel-pita:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off", "clean reveal motion"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });

  const creativePackage = await buildCreativePackage({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Highlight the falafel pita",
        creative_refinement:
          "Make it super addicting with a birdseye opening, fast tactile cuts, and a mouth-only bite near the end.",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    plannerCompletionFn: async ({ planningContext }) => {
      const response = buildMockCreativeDirectorResponse(planningContext, {
        creativeMode: "Punchy Fast",
      });
      response.candidate_concepts = [
        {
          id: "concept_primary",
          label: "Punchy Fast Director's Cut",
          summary: "Fast tactile falafel reel with a conversion-focused hero finish.",
          hook_strategy: "Snap open on the pita texture before the first beat drop.",
          pacing_profile: "punchy premium",
          production_style: "premium commercial realism",
          platform_emphasis: "Instagram Reels and Facebook conversion",
          conversion_emphasis: "Highlight the falafel pita",
          sensory_emphasis: "crisp fried exterior, warm steam, tahini gloss",
          why_this_concept: "It turns the falafel into a tactile hero while staying physically plausible.",
        },
      ];
      response.selected_concept = response.candidate_concepts[0];
      return JSON.stringify(response);
    },
  });

  assert.equal(
    creativePackage.seedance_planning_canon.compiler_version,
    TEST_SEEDANCE_COMPILER_VERSION
  );
  assert.equal(
    creativePackage.seedance_planning_canon.planner_version,
    TEST_SEEDANCE_PLANNER_VERSION
  );
  assert.equal(creativePackage.generation_package.render_strategy, "agentic_production_brief");
  assert.equal(
    creativePackage.generation_package.planner_version,
    TEST_SEEDANCE_PLANNER_VERSION
  );
  const promptText = getMainPrompt(creativePackage);
  assertLegacySeedancePrompt(promptText);
  assert.match(promptText, /Hook with a scroll-stopping reveal/i);
  assert.match(promptText, /Beat map:/i);
  assert.match(promptText, /0\.0-0\.8s:/i);
  assertPromptBeatMapMatchesShotPlan(creativePackage);
});

test("buildCreativePackage keeps raw trend language out of the compiled provider prompt without needing a repair", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });
  let attempts = 0;

  const creativePackage = await buildCreativePackage({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    plannerCompletionFn: async ({ planningContext, attempt }) => {
      attempts += 1;
      const trendLine =
        attempt === "repair" ? "disciplined hero plate hold" : "hero plate lock-off";
      const response = buildMockCreativeDirectorResponse(planningContext);
      response.candidate_concepts = [
        {
          id: "concept_primary",
          label: "Repairable Director's Cut",
          summary: "Repairable taco concept.",
          hook_strategy: "Open on the taco hero.",
          pacing_profile: "quick premium pacing",
          production_style: "premium commercial realism",
          platform_emphasis: "conversion",
          conversion_emphasis: "Drive direct orders",
          sensory_emphasis: "glossy braised meat",
          why_this_concept: "It should validate after one repair.",
        },
      ];
      response.selected_concept = response.candidate_concepts[0];
      response.seedance_planning_canon.trend_informed_staging = [trendLine];
      return JSON.stringify(response);
    },
  });

  assert.equal(attempts, 1);
  assert.equal(creativePackage.ready_to_generate, true);
  assert.doesNotMatch(creativePackage.generation_package.main_prompt, /hero plate lock-off/i);
  assert.match(creativePackage.generation_package.main_prompt, /disciplined hero plate hold/i);
});

test("buildCreativePackage repairs invisible food motion before compiling the final brief", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });
  let attempts = 0;

  const creativePackage = await buildCreativePackage({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct orders",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    plannerCompletionFn: async ({ planningContext, attempt }) => {
      attempts += 1;
      const response = buildMockCreativeDirectorResponse(planningContext);

      if (attempt !== "repair") {
        response.seedance_planning_canon.primary_motion_motif =
          "lift the taco toward camera";
        response.seedance_planning_canon.beats[2] = {
          ...response.seedance_planning_canon.beats[2],
          action: "Lift the taco toward camera with no visible support.",
          actor_visibility: "none",
          visible_cause: "",
          state_anchor:
            "same birria taco, same street-food close-up plating, same Birria House restaurant context",
        };
      }

      return JSON.stringify(response);
    },
  });

  assert.equal(attempts, 2);
  assert.equal(creativePackage.ready_to_generate, true);
  const promptText = getMainPrompt(creativePackage);
  assert.match(promptText, /Beat map:/i);
  assert.doesNotMatch(
    promptText,
    /no visible support/i
  );
});

test("buildCreativePackage upgrades a weak first-frame binding into the canonical continuity lock", async () => {
  const imageAnalysis = createImageAnalysis({
    subject_name: "Pepperoni pizza slice",
    dish_type: "Pepperoni pizza slice",
  });
  const restaurantContext = createRestaurantContextSnapshot({
    restaurant_name: "Adam's Pizza",
    cuisine_type: "Pizza",
    brand_voice: "Craveable fast-casual energy",
    atmosphere: "Busy open kitchen with warm storefront light",
  });
  const trendSignals = {
    cache_key: "pizza:pepperoni:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["tight cheese reveal", "rapid appetite hook"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });

  const creativePackage = await buildCreativePackage({
    existingCreativePackage: {
      question_answers: {
        business_objective: "Drive direct online orders",
      },
    },
    restaurantContextSnapshot: restaurantContext,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    plannerCompletionFn: async ({ planningContext }) => {
      const response = buildMockCreativeDirectorResponse(planningContext, {
        creativeMode: "Punchy Fast",
      });
      response.candidate_concepts = [
        {
          id: "concept_primary",
          label: "Late-Night Pizza Hook",
          summary: "Fast pizza concept that lands on a clean order trigger.",
          hook_strategy: "Open on the cheese pull immediately.",
          pacing_profile: "punchy premium",
          production_style: "premium commercial realism",
          platform_emphasis: "Instagram Reels",
          conversion_emphasis: "Drive direct online orders",
          sensory_emphasis: "molten cheese, glossy pepperoni, crisp crust",
          why_this_concept: "It keeps the pizza tactile and physically plausible.",
        },
      ];
      response.selected_concept = response.candidate_concepts[0];
      response.seedance_planning_canon.first_frame_binding =
        "Use the provided opener exactly and preserve the same pizza and restaurant setting.";
      response.seedance_planning_canon.primary_motion_motif = "clean cheese pull";
      response.seedance_planning_canon.beats = response.seedance_planning_canon.beats.map(
        (beat, index, beats) => {
          if (index === 0 || index === beats.length - 1) {
            return beat;
          }

          return {
            ...beat,
            action: `${beat.action} Keep the clean cheese pull story coherent across this shot.`,
            visible_cause:
              beat.actor_visibility === "hands_only"
                ? "a visible hand or utensil in frame causes the clean cheese pull"
                : beat.visible_cause,
          };
        }
      );
      return JSON.stringify(response);
    },
  });

  assert.equal(creativePackage.ready_to_generate, true);
  assert.equal(
    creativePackage.seedance_planning_canon.first_frame_binding,
    "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting."
  );
  assert.match(
    creativePackage.generation_package.main_prompt,
    /provided first-frame image/i
  );
});

test("buildCreativePackage fails explicitly when canon timing stays invalid after the repair pass", async () => {
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });
  let attempts = 0;

  await assert.rejects(
    () =>
      buildCreativePackage({
        existingCreativePackage: {
          question_answers: {
            business_objective: "Drive direct orders",
          },
        },
        restaurantContextSnapshot: restaurantContext,
        imageAnalysis,
        trendSignals,
        rankedStrategies,
        plannerCompletionFn: async () => {
          attempts += 1;
          return JSON.stringify({
            candidate_concepts: [
              {
                id: "concept_primary",
                label: "Broken Timing Concept",
                summary: "Broken timing concept.",
                hook_strategy: "Open on the taco hero.",
                pacing_profile: "quick premium pacing",
                production_style: "premium commercial realism",
                platform_emphasis: "conversion",
                conversion_emphasis: "Drive direct orders",
                sensory_emphasis: "glossy braised meat",
                why_this_concept: "This intentionally fails timing validation.",
              },
            ],
            selected_concept: {
              id: "concept_primary",
              label: "Broken Timing Concept",
              summary: "Broken timing concept.",
              hook_strategy: "Open on the taco hero.",
              pacing_profile: "quick premium pacing",
              production_style: "premium commercial realism",
              platform_emphasis: "conversion",
              conversion_emphasis: "Drive direct orders",
              sensory_emphasis: "glossy braised meat",
              why_this_concept: "This intentionally fails timing validation.",
            },
            constraint_audit: [
              {
                instruction: "Drive direct orders",
                status: "preserved",
                reason: "The planner kept the business objective.",
              },
            ],
            needs_clarification: false,
            clarification_reason: null,
            seedance_planning_canon: {
              compiler_version: TEST_SEEDANCE_COMPILER_VERSION,
              planner_version: TEST_SEEDANCE_PLANNER_VERSION,
              clip_mode: "single_clip_image_to_video",
              first_frame_binding:
                "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.",
              optimization_policy: "user-intent-first creative direction with a direct-response conversion lock",
              creative_mode: "Punchy Fast",
              restaurant_context: restaurantContext.summary,
              subject: {
                name: "Birria taco",
                dish_type: "Birria taco",
                plating_style: "street-food close-up",
                restaurant_name: "Birria House",
              },
              continuity_locks: [
                "Keep the same birria taco, ingredients, plating family, and restaurant setting continuous from the first frame through the finish.",
              ],
              realism_locks: [
                "Keep all food movement physically plausible and ingredient-true.",
              ],
              action_arc: {
                summary: "Broken timing concept.",
                hook: "Open on the taco already looking irresistible.",
                pacing: "quick premium pacing",
                goal: "Drive direct orders",
              },
              camera_language: "Tight macro hook and hero resolve.",
              style_language: "premium commercial realism, bold and craveable",
              production_target:
                "intentional cinematic framing, precise sensory detail, and addictive pacing",
              expansion_policy:
                "Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting.",
              trend_informed_staging: ["disciplined hero plate hold"],
              audio_direction:
                "Percussive bass hits with crisp transient accents and a clean resolved hero tail.",
              primary_motion_motif: "consomme dip",
              human_interaction_mode: "hands_only",
              visible_cause_rule:
                "Any moving food beat must show the hand, utensil, heat, or mouth cause driving it.",
              beats: [
                {
                  beat_id: "beat_1",
                  start_sec: 0.0,
                  end_sec: 2.0,
                  shot_type: "macro hook",
                  action: "Hook with the birria taco already locked to the first frame.",
                  camera: "extreme macro hero angle",
                  motion: "snap into focus with immediate appetite payoff",
                  sensory_goal: "glossy braised meat",
                  audio_cue: "opening beat hit",
                  continuity_note: "keep the same plated taco from the first frame",
                  actor_visibility: "none",
                  visible_cause:
                    "camera movement only while the plated dish stays physically still",
                  state_anchor:
                    "same birria taco, same street-food close-up plating, same Birria House restaurant context",
                  conversion_role: "hook",
                },
                {
                  beat_id: "beat_2",
                  start_sec: 2.0,
                  end_sec: 8.5,
                  shot_type: "hero resolve",
                  action: "Resolve into a premium hero hold for the birria taco.",
                  camera: "tight premium hero push-in",
                  motion: "settle into a stable premium hold",
                  sensory_goal: "final warmth, gloss, and craveability lock",
                  audio_cue: "resolved hero tail",
                  continuity_note: "return to the same plated taco and props",
                  actor_visibility: "none",
                  visible_cause:
                    "camera movement only while the plated dish stays physically still",
                  state_anchor:
                    "same birria taco, same street-food close-up plating, same Birria House restaurant context",
                  conversion_role: "Drive direct orders",
                },
              ],
              end_state: "Finish on the same birria taco in a polished hero hold ready to order.",
              hard_locks: [
                "No readable text, letters, numbers, logos, menus, packaging labels, subtitles, captions, or UI.",
              ],
              constraint_audit: [
                {
                  instruction: "Drive direct orders",
                  status: "preserved",
                  reason: "The planner kept the business objective.",
                },
              ],
              needs_clarification: false,
              clarification_reason: null,
            },
          });
        },
      }),
    /Studio agent creative planner failed validation: schema_invalid: The canon must include at least 5 exact beats for a full production brief.|timing_invalid:/i
  );

  assert.equal(attempts, 2);
});

test("buildCreativePackage requests JSON mode and logs pinpoint diagnostics when the creative planner returns invalid JSON", async () => {
  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];
  const capturedErrors = [];
  const longBrokenResponse =
    "{\"candidate_concepts\":[{\"id\":\"concept_primary\",\"label\":\"Crunch-Forward Hero Reveal\",\"summary\":\"" +
    "A fast, premium 9-second reel that opens on the exact sandwich image and escalates through tactile appetite proof. ".repeat(
      80
    );
  const imageAnalysis = createImageAnalysis();
  const restaurantContext = createRestaurantContextSnapshot();
  const trendSignals = {
    cache_key: "mexican:taco:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });

  console.error = (...args) => {
    capturedErrors.push(args);
  };

  global.fetch = async (_url, init) => {
    const requestBody = JSON.parse(String(init?.body || "{}"));
    requests.push(requestBody);
    return new Response(
      JSON.stringify({
        id: "chatcmpl-creative-test",
        model: "openai/gpt-5.4-mini",
        choices: [
          {
            finish_reason: "length",
            message: {
              role: "assistant",
              content: longBrokenResponse,
            },
          },
        ],
        usage: {
          prompt_tokens: 2151,
          completion_tokens: requestBody.max_completion_tokens,
          total_tokens: 2151 + requestBody.max_completion_tokens,
        },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    await assert.rejects(
      () =>
        buildCreativePackage({
          existingCreativePackage: {
            question_answers: {
              business_objective: "Drive direct orders",
            },
          },
          restaurantContextSnapshot: restaurantContext,
          imageAnalysis,
          trendSignals,
          rankedStrategies,
        }),
      /Studio agent creative planner failed validation: schema_invalid: Studio agent creative planner hit the completion limit before finishing valid JSON/
    );

    assert.equal(requests.length, 2);
    assert.equal(requests[0].max_completion_tokens, 4800);
    assert.equal(requests[1].max_completion_tokens, 6400);
    assert.equal(requests[0].max_tokens, undefined);
    assert.deepEqual(requests[0].provider, {
      require_parameters: true,
    });
    assert.equal(requests[0].response_format.type, "json_schema");
    assert.equal(
      requests[0].response_format.json_schema.name,
      "settro_seedance_planning_response"
    );
    assert.equal(requests[0].response_format.json_schema.strict, true);
    assert.equal(
      requests[0].response_format.json_schema.schema.properties.candidate_concepts.maxItems,
      3
    );
    assert.equal(
      requests[0].response_format.json_schema.schema.properties.seedance_planning_canon.properties.action_arc.properties.summary.maxLength,
      180
    );
    assert.equal(requests[1].response_format.type, "json_schema");

    const repairPrompt = requests[1].messages[1].content[0].text;
    assert.match(repairPrompt, /Previous planner response digest/);
    assert.equal(repairPrompt.length < 7000, true);
    assert.equal(
      repairPrompt.includes(longBrokenResponse.slice(1200, 2200)),
      false
    );

    assert.equal(capturedErrors.length, 2);
    assert.equal(capturedErrors[0][0], "Studio agent creative planner invalid JSON");
    assert.equal(capturedErrors[0][1].request_id.length > 0, true);
    assert.equal(capturedErrors[0][1].attempt, "initial");
    assert.equal(capturedErrors[0][1].response_id, "chatcmpl-creative-test");
    assert.equal(capturedErrors[0][1].finish_reason, "length");
    assert.equal(capturedErrors[0][1].completion_limit_hit, true);
    assert.match(
      capturedErrors[0][1].parse_error,
      /Unterminated string in JSON at position \d+/
    );
    assert.equal(capturedErrors[0][1].content_length > 0, true);
    assert.match(capturedErrors[0][1].content_preview, /candidate_concepts/);
    assert.match(capturedErrors[0][1].content_suffix_preview, /tactile appetite proof/);
    assert.equal(
      capturedErrors[0][1].response_format_type,
      "json_schema"
    );
    assert.equal(
      capturedErrors[0][1].response_schema_name,
      "settro_seedance_planning_response"
    );
    assert.equal(capturedErrors[0][1].max_completion_tokens, 4800);
    assert.equal(capturedErrors[0][1].system_prompt_length > 0, true);
    assert.equal(capturedErrors[0][1].user_prompt_length > 0, true);
    assert.equal(capturedErrors[0][1].usage.completion_tokens, 4800);
    assert.equal(capturedErrors[1][1].attempt, "repair");
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

test("buildCreativePackage retries a length-truncated creative planner response with a higher completion budget", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalStudioAgentModel = process.env.STUDIO_AGENT_MODEL;
  const requests = [];
  let attempts = 0;
  const longBrokenResponse =
    "{\"candidate_concepts\":[{\"id\":\"concept_primary\",\"label\":\"Crunch-Forward Hero Reveal\",\"summary\":\"" +
    "A fast, premium 9-second reel that opens on the exact sandwich image and escalates through tactile appetite proof. ".repeat(
      80
    );
  const imageAnalysis = createImageAnalysis({
    subject_name: "Pepperoni flatbread pizza",
    dish_type: "Flatbread pizza",
    plausible_motion_moments: ["slice-lift cheese stretch"],
    summary: "Pepperoni flatbread on a white plate with browned crust and glossy cheese",
  });
  const restaurantContext = createRestaurantContextSnapshot({
    restaurant_name: "Roc Local",
    summary:
      "Roc Local is a casual dining restaurant with a craveable pepperoni flatbread pizza hero.",
  });
  const trendSignals = {
    cache_key: "pizza:flatbread:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["impact-led open", "dynamic angle changes"],
    notes: [],
  };
  const rankedStrategies = rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode: null,
  });
  const repairedResponse = buildMockCreativeDirectorResponse({
    imageAnalysis,
    restaurantContextSnapshot: restaurantContext,
    trendSnapshot: { patterns: trendSignals.signals },
    selectedCreativeModeLabel: "premium viral appetite reel",
    priorAnswers: {
      business_objective: "Drive appetite and menu desire",
    },
    userIntentContract: {
      intent_summary: "Make it fast, premium, and highly engaging.",
      explicit_wants: ["Fast paced", "billion-dollar value"],
    },
    policyProfile: {},
  });

  global.fetch = async (_url, init) => {
    const requestBody = JSON.parse(String(init?.body || "{}"));
    requests.push(requestBody);
    attempts += 1;

    if (attempts === 1 || requestBody.max_completion_tokens <= requests[0].max_completion_tokens) {
      return new Response(
        JSON.stringify({
          id: `chatcmpl-creative-length-${attempts}`,
          model: "openai/gpt-5.4-mini",
          choices: [
            {
              finish_reason: "length",
              message: {
                role: "assistant",
                content: longBrokenResponse,
              },
            },
          ],
          usage: {
            prompt_tokens: 2400,
            completion_tokens: requestBody.max_completion_tokens,
            total_tokens: 2400 + requestBody.max_completion_tokens,
          },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({
        id: "chatcmpl-creative-repair-success",
        model: "openai/gpt-5.4-mini",
        choices: [
          {
            finish_reason: "stop",
            message: {
              role: "assistant",
              content: JSON.stringify(repairedResponse),
            },
          },
        ],
        usage: {
          prompt_tokens: 2600,
          completion_tokens: 3600,
          total_tokens: 6200,
        },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";

  try {
    const creativePackage = await buildCreativePackage({
      existingCreativePackage: {
        question_answers: {
          business_objective: "Drive appetite and menu desire",
        },
      },
      restaurantContextSnapshot: restaurantContext,
      imageAnalysis,
      trendSignals,
      rankedStrategies,
    });

    assert.equal(requests.length, 2);
    assert.equal(requests[0].max_completion_tokens >= 3200, true);
    assert.equal(
      requests[1].max_completion_tokens > requests[0].max_completion_tokens,
      true
    );
    assert.equal(
      creativePackage.seedance_planning_canon.beats.length >= 5,
      true
    );
    assertPromptBeatMapMatchesShotPlan(creativePackage);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
    if (originalStudioAgentModel === undefined) {
      delete process.env.STUDIO_AGENT_MODEL;
    } else {
      process.env.STUDIO_AGENT_MODEL = originalStudioAgentModel;
    }
  }
});

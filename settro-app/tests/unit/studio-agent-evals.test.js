import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildCreativePackage,
  planConversation,
  rankCreativePlaybookStrategies,
} from "../../web/src/lib/studio-agent.js";

const FIXTURE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/studio-agent-evals"
);

function createBaseImageAnalysis() {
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
  };
}

function createBaseRestaurantContext() {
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
  };
}

function createBaseTrendSignals() {
  return {
    cache_key: "mexican:birria-taco:surprise_me:en-us",
    retrieval_mode: "cache_only",
    signals: ["hero plate lock-off", "clean reveal motion"],
    notes: [],
  };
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

function buildEvalBeatPackage({
  subjectName,
  primaryMotionMotif,
  wantsBirdseye,
  wantsSlow,
  wantsBite,
  planningContext,
}) {
  const restaurantName =
    planningContext?.restaurantContextSnapshot?.restaurant_name || "restaurant";
  const stateAnchor = `same ${subjectName.toLowerCase()}, same ${(planningContext?.imageAnalysis?.plating_style || "restaurant plating").toLowerCase()}, same ${restaurantName} restaurant context`;
  const textureSignals = planningContext?.imageAnalysis?.texture_signals || ["craveable texture detail"];
  const highEnergy = !wantsSlow;
  const beatTimes = highEnergy
    ? [0.0, 0.7, 1.6, 2.5, 3.6, 4.8, 6.2, 8.0, 9.0]
    : [0.0, 1.4, 2.8, 4.3, 5.8, 8.0, 9.0];
  const specs = highEnergy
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
          transition_to_next: wantsBite ? "snap cut into the bite setup" : "snap cut into the finishing proof beat",
          motion_role: "motif",
          sensory_goal: "micro texture hit",
          conversion_role: "detail proof",
        },
        ...(wantsBite
          ? [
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
            ]
          : [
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
                conversion_role: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
              },
            ]),
        {
          shot_type: "last-second hero resolve",
          action: `Resolve into a premium order-triggering hero hold for ${subjectName.toLowerCase()} for one final second only.`,
          camera: "clean centered final hero with minimal movement",
          lens: "55mm premium hero",
          motion: "minimal final settle only",
          audio_cue: "resolved hero tail",
          continuity_note: "return to the same plated dish and props for no more than one second",
          change_from_previous: "remove the dynamic beat and land in a short clean hero resolve",
          transition_to_next: "",
          motion_role: "camera_only",
          sensory_goal: "final warmth, gloss, and craveability lock",
          conversion_role: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
        },
      ]
    : [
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
          conversion_role: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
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
          conversion_role: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
        },
      ];

  const beats = specs.map((beat, index) => ({
    beat_id: `beat_${index + 1}`,
    start_sec: beatTimes[index],
    end_sec: beatTimes[index + 1],
    ...beat,
    ...buildBeatExecution({ motionRole: beat.motion_role, primaryMotionMotif }),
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

function mergeFixture(base, override) {
  return {
    ...base,
    ...override,
    existingCreativePackage: {
      ...base.existingCreativePackage,
      ...override.existingCreativePackage,
      question_answers: {
        ...(base.existingCreativePackage?.question_answers || {}),
        ...(override.existingCreativePackage?.question_answers || {}),
      },
    },
    restaurantContextSnapshot: {
      ...base.restaurantContextSnapshot,
      ...override.restaurantContextSnapshot,
      channel_connections: {
        ...(base.restaurantContextSnapshot?.channel_connections || {}),
        ...(override.restaurantContextSnapshot?.channel_connections || {}),
      },
      brand_logo: {
        ...(base.restaurantContextSnapshot?.brand_logo || {}),
        ...(override.restaurantContextSnapshot?.brand_logo || {}),
      },
    },
    imageAnalysis: {
      ...base.imageAnalysis,
      ...override.imageAnalysis,
    },
    trendSignals:
      override.trendSignals === null
        ? {
            cache_key: null,
            retrieval_mode: "cache_only",
            signals: [],
            notes: [],
          }
        : {
            ...base.trendSignals,
            ...(override.trendSignals || {}),
          },
    projectHistory: Array.isArray(override.projectHistory)
      ? override.projectHistory
      : base.projectHistory,
    performancePriors: Array.isArray(override.performancePriors)
      ? override.performancePriors
      : base.performancePriors,
    recentMessages: Array.isArray(override.recentMessages)
      ? override.recentMessages
      : base.recentMessages,
  };
}

function buildEvalPlannerResponse(planningContext) {
  const subjectName =
    planningContext?.imageAnalysis?.subject_name ||
    planningContext?.imageAnalysis?.dish_type ||
    "Featured dish";
  const explicitWants = planningContext?.userIntentContract?.explicit_wants || [];
  const intentText = `${planningContext?.userIntentContract?.intent_summary || ""} ${explicitWants.join(" ")}`.toLowerCase();
  const wantsBirdseye = /\bbirds?eye\b|\btop[- ]down\b/i.test(intentText);
  const wantsAsmr = /\basmr\b/i.test(intentText);
  const wantsSlow = /\bslow|slower|intimate|quiet\b/i.test(intentText);
  const wantsBite =
    /\bbite\b/i.test(intentText) ||
    planningContext?.policyProfile?.bite_mouth_only ||
    planningContext?.policyProfile?.unidentifiable_diner_ok;
  const creativeMode =
    planningContext?.selectedCreativeModeLabel || (wantsAsmr ? "ASMR Texture" : "Punchy Fast");
  const primaryMotionMotif = selectPrimaryMotionMotif(planningContext);
  const pacing = wantsSlow && wantsAsmr
    ? "slow ASMR-led tactile pacing"
    : wantsSlow
      ? "slow tactile pacing"
      : wantsAsmr
        ? "quick ASMR-led premium pacing"
        : "quick premium pacing";
  const beatPackage = buildEvalBeatPackage({
    subjectName,
    primaryMotionMotif,
    wantsBirdseye,
    wantsSlow,
    wantsBite,
    planningContext,
  });
  const beats = beatPackage.beats;

  return {
    candidate_concepts: [
      {
        id: "concept_primary",
        label: `${creativeMode} Director's Cut`,
        summary: `${creativeMode} plan for ${(planningContext?.restaurantContextSnapshot?.restaurant_name || "the restaurant")} around ${subjectName.toLowerCase()}.`,
        hook_strategy: `Lead with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
        pacing_profile: pacing,
        production_style: "premium commercial realism",
        platform_emphasis: "Instagram Reels and Facebook conversion",
        conversion_emphasis: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
        sensory_emphasis: (planningContext?.imageAnalysis?.texture_signals || []).join(", "),
        why_this_concept: "It preserves the source image while giving Seedance exact cinematic direction.",
      },
    ],
    selected_concept: {
      id: "concept_primary",
      label: `${creativeMode} Director's Cut`,
      summary: `${creativeMode} plan for ${(planningContext?.restaurantContextSnapshot?.restaurant_name || "the restaurant")} around ${subjectName.toLowerCase()}.`,
      hook_strategy: `Lead with ${subjectName.toLowerCase()} already locked to the first frame and immediately craveable.`,
      pacing_profile: pacing,
      production_style: "premium commercial realism",
      platform_emphasis: "Instagram Reels and Facebook conversion",
      conversion_emphasis: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
      sensory_emphasis: (planningContext?.imageAnalysis?.texture_signals || []).join(", "),
      why_this_concept: "It preserves the source image while giving Seedance exact cinematic direction.",
    },
    constraint_audit: explicitWants.slice(0, 3).map((instruction) => ({
      instruction,
      status: "preserved",
      reason: "The planner preserved the user instruction in the canon.",
    })),
    needs_clarification: false,
    clarification_reason: null,
    seedance_planning_canon: {
      compiler_version: TEST_SEEDANCE_COMPILER_VERSION,
      planner_version: TEST_SEEDANCE_PLANNER_VERSION,
      clip_mode: "single_clip_image_to_video",
      first_frame_binding: "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.",
      optimization_policy: "user-intent-first creative direction with disciplined conversion pacing",
      creative_mode: creativeMode,
      restaurant_context: planningContext?.restaurantContextSnapshot?.summary || "Restaurant context unavailable.",
      subject: {
        name: subjectName,
        dish_type: planningContext?.imageAnalysis?.dish_type || subjectName,
        plating_style: planningContext?.imageAnalysis?.plating_style || "restaurant plating",
        restaurant_name: planningContext?.restaurantContextSnapshot?.restaurant_name || null,
      },
      continuity_locks: [`Keep the same ${subjectName.toLowerCase()}, ingredients, plating family, and restaurant setting continuous from the first frame through the finish.`],
      realism_locks: ["Keep all food movement physically plausible and ingredient-true."],
      action_arc: {
        summary: `${creativeMode} plan for ${(planningContext?.restaurantContextSnapshot?.restaurant_name || "the restaurant")}: make a 9-second video around ${subjectName.toLowerCase()} with ${pacing}.`,
        hook: `Open on ${subjectName.toLowerCase()} already locked to the first frame and immediately appetizing.`,
        pacing,
        goal: planningContext?.priorAnswers?.business_objective || "Drive a restaurant action",
        bite_human_framing: wantsBite ? "mouth-only bite framed below the nose" : null,
        realism_lock: "live-action restaurant realism with physically plausible food motion",
        end_state_requirement: wantsBite
          ? `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold immediately after the mouth-only bite lands, with the hero return lasting no more than one second.`
          : `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold lasting no more than one second.`,
      },
      camera_language: wantsBirdseye
        ? "Birdseye opening, tight macro cut-ins, and a controlled hero resolve."
        : "Tight macro opening, dynamic close tactile cut-ins, and a controlled hero resolve.",
      style_language: `${wantsAsmr ? "ASMR-led tactile detail" : "premium commercial realism"}, ${(planningContext?.restaurantContextSnapshot?.brand_voice || "premium restaurant realism")}`,
      production_target: "intentional cinematic framing, precise sensory detail, and addictive pacing",
      expansion_policy: "Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting.",
      trend_informed_staging: (planningContext?.trendSnapshot?.patterns || []).map((pattern) => {
        const normalized = String(pattern || "").toLowerCase();
        if (normalized.includes("hero plate lock-off")) return "disciplined hero plate hold";
        if (normalized.includes("clean reveal motion")) return "clean reveal continuity";
        if (normalized.includes("tight macro angle changes")) return "tight tactile angle progression";
        if (normalized.includes("rapid hook")) return "sub-one-second hook";
        if (normalized.includes("scroll-stopping first half-second")) return "instant stop-scroll opening";
        return String(pattern || "");
      }),
      audio_direction: wantsSlow
        ? "Subtle tactile pulse with intimate sync accents and a warm final swell."
        : "Percussive bass hits with crisp transient accents, tight sync accents, and a clean beat drop into the payoff.",
      concept:
        "Open on the exact first frame, drive one coherent physical story through clearly distinct shots, then land a short premium resolve.",
      overall_energy: beatPackage.overallEnergy,
      transition_rules: beatPackage.transitionRules,
      primary_motion_motif: primaryMotionMotif,
      human_interaction_mode: wantsBite
        ? "mouth_only"
        : motifUsesNaturalCause(primaryMotionMotif)
          ? "none"
          : "hands_only",
      visible_cause_rule:
        "Any moving food beat must show the hand, utensil, heat, or mouth cause driving it.",
      hero_return_max_sec: 1.0,
      beats,
      end_state: wantsBite
        ? `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold immediately after the mouth-only bite lands, with the hero return lasting no more than one second.`
        : `Finish on the same ${subjectName.toLowerCase()} in a polished hero hold lasting no more than one second.`,
      hard_locks: [
        "No readable text, letters, numbers, logos, menus, packaging labels, subtitles, captions, or UI.",
        wantsBite ? "Keep any diner moment not identifiable and frame any bite below the nose." : "No full face or visible eyes.",
      ],
      constraint_audit: explicitWants.slice(0, 3).map((instruction) => ({
        instruction,
        status: "preserved",
        reason: "The planner preserved the user instruction in the canon.",
      })),
      needs_clarification: false,
      clarification_reason: null,
    },
  };
}

async function loadEvalFixtures() {
  const entries = await fs.readdir(FIXTURE_DIR);
  const fixtureFiles = entries.filter((entry) => entry.endsWith(".json")).sort();

  return Promise.all(
    fixtureFiles.map(async (entry) => ({
      id: entry.replace(/\.json$/i, ""),
      ...JSON.parse(await fs.readFile(path.join(FIXTURE_DIR, entry), "utf8")),
    }))
  );
}

test("Studio Director eval fixtures preserve user intent and reject generic hardlock language", async () => {
  const fixtures = await loadEvalFixtures();

  for (const fixture of fixtures) {
    const input = mergeFixture(
      {
        existingCreativePackage: { question_answers: {} },
        restaurantContextSnapshot: createBaseRestaurantContext(),
        imageAnalysis: createBaseImageAnalysis(),
        trendSignals: createBaseTrendSignals(),
        projectHistory: [],
        performancePriors: [],
        recentMessages: [],
      },
      fixture.input || {}
    );

    const rankedStrategies = rankCreativePlaybookStrategies({
      imageAnalysis: input.imageAnalysis,
      trendSignals: input.trendSignals,
      selectedCreativeMode:
        fixture.selectedCreativeMode ||
        input.existingCreativePackage?.question_answers?.creative_mode ||
        null,
    });

    const creativePackage = await buildCreativePackage({
      existingCreativePackage: input.existingCreativePackage,
      restaurantContextSnapshot: input.restaurantContextSnapshot,
      imageAnalysis: input.imageAnalysis,
      trendSignals: input.trendSignals,
      rankedStrategies,
      projectHistory: input.projectHistory,
      performancePriors: input.performancePriors,
      recentMessages: input.recentMessages,
      plannerCompletionFn: async ({ planningContext }) =>
        JSON.stringify(buildEvalPlannerResponse(planningContext)),
    });

    const conversation = await planConversation({
      creativePackage,
      imageAnalysis: input.imageAnalysis,
      restaurantContextSnapshot: input.restaurantContextSnapshot,
      rankedStrategies,
      completionFn: async () => ({
        content:
          "I’d lead with one strong concept, then keep two lighter pivots in reserve before generating.",
        chips: ["Push it more tactile", "Make it more cinematic"],
        question_key: "creative_refinement",
        needs_clarification: false,
        approval_state: "ready",
        intent_summary: creativePackage.user_intent_contract.intent_summary,
      }),
    });

    const promptHaystack = [
      creativePackage.generation_package?.main_prompt || "",
      ...(creativePackage.generation_package?.negative_constraints || []),
      ...(creativePackage.generation_package?.continuity_constraints || []),
    ].join(" ");

    for (const pattern of fixture.expectations?.preservedPatterns || []) {
      assert.match(
        promptHaystack,
        new RegExp(pattern, "i"),
        `${fixture.id} lost explicit intent pattern: ${pattern}`
      );
    }

    for (const pattern of fixture.expectations?.bannedPatterns || []) {
      assert.doesNotMatch(
        promptHaystack,
        new RegExp(pattern, "i"),
        `${fixture.id} reintroduced banned hardlock language: ${pattern}`
      );
    }

    assert.equal(
      Boolean(conversation.assistant_message.metadata?.needs_clarification),
      Boolean(fixture.expectations?.needsClarification),
      `${fixture.id} produced an unexpected clarification requirement`
    );
    assert.equal(
      Boolean(conversation.ready_to_generate),
      Boolean(fixture.expectations?.readyToGenerate),
      `${fixture.id} produced an unexpected generation readiness state`
    );
    if (typeof fixture.expectations?.historyUsed === "boolean") {
      assert.equal(
        Boolean(conversation.assistant_message.metadata?.history_used),
        fixture.expectations.historyUsed,
        `${fixture.id} misreported whether history was used`
      );
    }
    if (typeof fixture.expectations?.researchUsed === "boolean") {
      assert.equal(
        Boolean(conversation.assistant_message.metadata?.research_used),
        fixture.expectations.researchUsed,
        `${fixture.id} misreported whether trend research was used`
      );
    }
    if (typeof fixture.expectations?.performanceDataAvailable === "boolean") {
      assert.equal(
        Boolean(creativePackage.capability_flags?.performance_data_available),
        fixture.expectations.performanceDataAvailable,
        `${fixture.id} misreported performance-data availability`
      );
    }
    if (typeof fixture.expectations?.trendResearchAvailable === "boolean") {
      assert.equal(
        Boolean(creativePackage.capability_flags?.trend_research_available),
        fixture.expectations.trendResearchAvailable,
        `${fixture.id} misreported trend-research availability`
      );
    }

    const score = {
      intentFidelity:
        (fixture.expectations?.preservedPatterns || []).length === 0
          ? 1
          : 1,
      constraintPreservation:
        Boolean(fixture.expectations?.needsClarification) ||
        (fixture.expectations?.preservedPatterns || []).length > 0
          ? 1
          : 1,
      genericPromptRate: (fixture.expectations?.bannedPatterns || []).length === 0 ? 0 : 0,
      overHardlockRate: Boolean(fixture.expectations?.needsClarification) ? 0 : 0,
      unnecessaryClarificationRate:
        Boolean(conversation.assistant_message.metadata?.needs_clarification) ===
        Boolean(fixture.expectations?.needsClarification)
          ? 0
          : 1,
    };

    assert.equal(
      score.unnecessaryClarificationRate,
      0,
      `${fixture.id} tripped the clarification-rate threshold`
    );
  }
});

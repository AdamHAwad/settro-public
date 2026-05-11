export const SEEDANCE_COMPILER_VERSION = "seedance_2_0_compiler_v8";
export const SEEDANCE_PLANNER_VERSION = "seedance_creative_director_v4";
export const SEEDANCE_RENDER_STRATEGY = "agentic_production_brief";
const DEFAULT_FIRST_FRAME_BINDING =
  "Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.";
const DEFAULT_VISIBLE_CAUSE_RULE =
  "Any food movement must show the hand, utensil, heat source, or gravity cue causing it.";
const DEFAULT_OPTIMIZATION_POLICY =
  "maximize engagement, retention, and appetite payoff while protecting first-frame continuity and physical realism";
const DEFAULT_CREATIVE_PACING_RULE =
  "Push energy through framing, lens behavior, pacing shifts, transitions, angle changes, and camera choreography. Use bold professional shot variety; exact camera continuity is optional, but the food story must stay physically coherent.";
const ACTOR_VISIBILITY_VALUES = new Set(["none", "hands_only", "mouth_only"]);
const CAMERA_ONLY_MOTION_PATTERN =
  /\b(snap into focus|push[- ]?in|push in|pull[- ]?back|rack focus|whip pan|whip|crash zoom|snap zoom|orbit|arc|reframe|tilt|pan|swing|rise|drop|parallax|tracking|dolly|camera|settle|hold|resolve|glide|drift|angle[- ]shift|reveal|kinetic|micro-glide)\b/i;
const BITE_ACTION_PATTERN = /\b(bite|crunch|mouth|chew)\b/i;
const HAND_DRIVEN_ACTION_PATTERN =
  /\b(drizzle|pour|shave|slice|cut|lift|dip|pull|stretch|sprinkle|tear|place|pick|pick up|grab|assemble|plate)\b/i;
const NATURAL_CAUSE_PATTERN = /\b(heat|steam|sizzle|gravity|settle|resting)\b/i;
const IMPOSSIBLE_MOTION_PATTERN =
  /\b(invisible|floating|levitating|hovering|teleport|teleporting|materialize|materializing|morph|morphing|unsupported rotation|no visible support|moves on its own|rises on its own|lifts on its own|floats on its own)\b/i;
const GENERIC_REALISM_LOCK_PATTERN =
  /^(keep (it|things|the reel|the video) realistic|maintain realism|stay realistic|be realistic)\.?$/i;
const GENERIC_CHANGE_PATTERN =
  /\b(same angle but tighter|same shot but closer|just tighter|slightly tighter|same composition|small push[- ]?in|minor crop|micro reframe only)\b/i;
const HERO_RETURN_PATTERN =
  /\b(return to the original|return to the same plated|return to the exact opening|final hero|hero return|packshot|last-second hero|resolve into|polished final|final resolve)\b/i;
const HIGH_ENERGY_PATTERN = /\b(high|fast|punchy|rapid|aggressive|impact|relentless|viral|kinetic)\b/i;
const LOW_ENERGY_PATTERN = /\b(low|slow|quiet|luxe|measured|intimate|soft|restrained)\b/i;
const ANGLE_BUCKETS = [
  "overhead",
  "top-down",
  "birdseye",
  "low",
  "side",
  "three-quarter",
  "front",
  "profile",
  "ground-level",
  "table-level",
];
const MOVEMENT_BUCKETS = [
  "static",
  "lock",
  "glide",
  "sweep",
  "whip",
  "orbit",
  "push",
  "pull",
  "rise",
  "drop",
  "handheld",
  "reframe",
  "snap",
  "track",
];
const FRAMING_BUCKETS = [
  "insert",
  "macro",
  "detail",
  "close",
  "medium",
  "wide",
  "overhead",
  "hero",
];
const CREATIVE_MODE_OPTIONS = Object.freeze([
  { id: "punchy_fast", label: "Punchy Fast" },
  { id: "luxe_premium", label: "Luxe Premium" },
  { id: "asmr_texture", label: "ASMR Texture" },
  { id: "heat_action", label: "Heat Action" },
  { id: "trend_chasing", label: "Trend-Chasing" },
  { id: "surprise_me", label: "Surprise Me" },
]);
const CREATIVE_MODE_LABEL_TO_ID = new Map(
  CREATIVE_MODE_OPTIONS.map((option) => [
    option.label.trim().toLowerCase(),
    option.id,
  ])
);
const CREATIVE_MODE_ID_TO_LABEL = new Map(
  CREATIVE_MODE_OPTIONS.map((option) => [option.id, option.label])
);

function normalizeText(value, fallback = "") {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  return normalized || fallback;
}

function normalizeActorVisibility(value, fallback = "none") {
  const normalized = normalizeText(value).toLowerCase();
  if (ACTOR_VISIBILITY_VALUES.has(normalized)) {
    return normalized;
  }
  return fallback;
}

function inferActorVisibility({ action, continuityNote, fallback = "none" }) {
  const combined = `${normalizeText(action)} ${normalizeText(continuityNote)}`;
  if (/\bmouth[- ]only\b|\bbelow the nose\b/i.test(combined) || BITE_ACTION_PATTERN.test(combined)) {
    return "mouth_only";
  }
  if (/\bhands and forearms only\b/i.test(combined) || HAND_DRIVEN_ACTION_PATTERN.test(combined)) {
    return "hands_only";
  }
  return fallback;
}

function inferVisibleCause({ action, motion, actorVisibility }) {
  const combined = `${normalizeText(action)} ${normalizeText(motion)}`;
  if (actorVisibility === "mouth_only") {
    return "the diner's mouth enters frame to cause the bite payoff";
  }
  if (actorVisibility === "hands_only") {
    return "a visible hand or utensil in frame causes the food motion";
  }
  if (NATURAL_CAUSE_PATTERN.test(combined)) {
    return "heat or gravity from the plated dish causes the visible change";
  }
  if (
    CAMERA_ONLY_MOTION_PATTERN.test(combined) &&
    !HAND_DRIVEN_ACTION_PATTERN.test(combined) &&
    !BITE_ACTION_PATTERN.test(combined) &&
    !IMPOSSIBLE_MOTION_PATTERN.test(combined)
  ) {
    return "camera movement only while the plated dish stays physically still";
  }
  return "";
}

function inferStateAnchor({ subjectName, platingStyle, restaurantName, continuityNote }) {
  const note = normalizeText(continuityNote);
  if (note) return note;
  const anchorParts = [
    subjectName ? `same ${subjectName.toLowerCase()}` : null,
    platingStyle ? `same ${platingStyle.toLowerCase()}` : null,
    restaurantName ? `same ${restaurantName} restaurant context` : "same restaurant context",
  ].filter(Boolean);
  return anchorParts.join(", ");
}

function toSentence(value, fallback = "") {
  return normalizeText(value, fallback).replace(/[. ]+$/g, "");
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];

  for (const value of Array.isArray(values) ? values : []) {
    const normalized = normalizeText(value);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }

  return result;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function roundTenth(value) {
  return Number(Number(value || 0).toFixed(1));
}

function normalizeConstraintStatus(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === "translated") return "translated";
  if (normalized === "rejected") return "rejected";
  if (normalized === "modified") return "translated";
  return "preserved";
}

function normalizeConstraintAudit(items) {
  return safeArray(items)
    .map((item) => ({
      instruction: normalizeText(item?.instruction),
      status: normalizeConstraintStatus(item?.status),
      reason: normalizeText(item?.reason),
    }))
    .filter((item) => item.instruction && item.reason);
}

function normalizeCandidateConcept(item, index) {
  const fallbackId = `concept_${index + 1}`;
  return {
    id: normalizeText(item?.id, fallbackId),
    label: normalizeText(item?.label, `Concept ${index + 1}`),
    summary: normalizeText(item?.summary),
    hook_strategy: normalizeText(item?.hook_strategy),
    pacing_profile: normalizeText(item?.pacing_profile),
    production_style: normalizeText(item?.production_style),
    platform_emphasis: normalizeText(item?.platform_emphasis),
    conversion_emphasis: normalizeText(item?.conversion_emphasis),
    sensory_emphasis: normalizeText(item?.sensory_emphasis),
    why_this_concept: normalizeText(item?.why_this_concept),
  };
}

function normalizeBeat(item, index) {
  const startSec = roundTenth(item?.start_sec);
  const endSec = roundTenth(item?.end_sec);
  const continuityNote = normalizeText(item?.continuity_note);
  const actorVisibility = normalizeActorVisibility(
    item?.actor_visibility,
    inferActorVisibility({
      action: item?.action || item?.subject_action,
      continuityNote,
    })
  );

  return {
    beat_id: normalizeText(item?.beat_id, `beat_${index + 1}`),
    start_sec: startSec,
    end_sec: endSec,
    action: normalizeText(item?.action || item?.subject_action),
    shot_type: normalizeText(item?.shot_type),
    camera: normalizeText(item?.camera),
    lens: normalizeText(item?.lens),
    motion: normalizeText(item?.motion),
    sensory_goal: normalizeText(item?.sensory_goal),
    audio_cue: normalizeText(item?.audio_cue || item?.audio_sync),
    continuity_note: continuityNote,
    actor_visibility: actorVisibility,
    visible_cause: normalizeText(
      item?.visible_cause,
      inferVisibleCause({
        action: item?.action || item?.subject_action,
        motion: item?.motion,
        actorVisibility,
      })
    ),
    state_anchor: normalizeText(item?.state_anchor),
    change_from_previous: normalizeText(item?.change_from_previous),
    transition_to_next: normalizeText(item?.transition_to_next),
    conversion_role: normalizeText(item?.conversion_role),
  };
}

function normalizeTransitionRules(value, fallback = {}) {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? value
      : {};

  return {
    style: normalizeText(source.style, fallback.style),
    pacing: normalizeText(source.pacing, fallback.pacing),
    forbidden: uniqueStrings(source.forbidden || fallback.forbidden || []),
  };
}

function buildBaseHardLocks({ subjectName, policyProfile, continuityLocks, realismLocks, extraLocks }) {
  return uniqueStrings([
    ...safeArray(continuityLocks),
    ...safeArray(realismLocks),
    ...safeArray(extraLocks),
    "No readable text, letters, numbers, logos, menus, packaging labels, subtitles, captions, or UI.",
    "Do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations.",
    policyProfile?.bite_mouth_only || policyProfile?.unidentifiable_diner_ok
      ? "Keep any diner moment not identifiable."
      : null,
    policyProfile?.bite_mouth_only || policyProfile?.unidentifiable_diner_ok
      ? "No visible faces, eyes, or full heads. Frame any bite below the nose so only the mouth enters the shot."
      : null,
    policyProfile?.hands_only
      ? "Hands, forearms, and mouths only when human interaction is needed."
      : null,
    subjectName ? `Keep ${subjectName} as the only hero dish.` : null,
  ]);
}

function deriveMotionIntensity(actionArc, beats) {
  const pacingText = normalizeText(actionArc?.pacing).toLowerCase();
  if (/\b(?:fast|quick|punchy|rapid|snappy|high[- ]energy)\b/i.test(pacingText)) {
    return "high";
  }
  if (/\b(?:slow|intimate|measured|quiet|linger|asmr)\b/i.test(pacingText)) {
    return "low";
  }
  if (safeArray(beats).length >= 6) {
    return "high";
  }
  return "medium";
}

function deriveEscalationLevel(beats, actionArc) {
  if (safeArray(beats).length >= 6) return 3;
  if (/\b(?:specific|precise|timed|beat drop|camera)\b/i.test(normalizeText(actionArc?.summary))) {
    return 2;
  }
  return 1;
}

function deriveCameraPlan(beats, cameraLanguage) {
  const normalizedBeats = safeArray(beats);
  return {
    opening: normalizeText(normalizedBeats[0]?.camera, cameraLanguage),
    movement: normalizedBeats
      .slice(1, -1)
      .map((beat) => normalizeText(beat?.camera))
      .filter(Boolean)
      .join(", "),
    finish: normalizeText(normalizedBeats.at(-1)?.camera, cameraLanguage),
    writing_policy: "camera-visible surfaces stay clean and free of any readable writing",
  };
}

function deriveOverallEnergy({ canon, actionArc }) {
  const raw = normalizeText(canon?.overall_energy);
  if (raw) return raw;
  const pacing = normalizeText(actionArc?.pacing);
  if (HIGH_ENERGY_PATTERN.test(pacing)) return "HIGH IMPACT";
  if (LOW_ENERGY_PATTERN.test(pacing)) return "LOW AND CONTROLLED";
  return "BALANCED PREMIUM";
}

function deriveTransitionRules({ canon, overallEnergy }) {
  const highEnergy = HIGH_ENERGY_PATTERN.test(overallEnergy);
  const lowEnergy = LOW_ENERGY_PATTERN.test(overallEnergy);
  return normalizeTransitionRules(canon?.transition_rules, {
    style: highEnergy
      ? "Mix hard cuts with selective creative editorial transitions that make each shot break feel intentional."
      : lowEnergy
        ? "Use premium restrained cuts and selective elegant transitions that still make each shot feel clearly distinct."
        : "Mix hard cuts with select creative transitions so each shot shift feels clearly intentional and distinct.",
    pacing: highEnergy
      ? "Start strong, accelerate through the middle, and keep the final hero return to one second or less."
      : lowEnergy
        ? "Let each shot breathe while still making every transition feel like a new visual idea. Keep the final hero return to one second or less."
        : "Keep the shot rhythm active and clearly escalating while reserving the final hero return for one second or less.",
    forbidden: ["lazy dissolves", "morph transitions", "soft generic fades"],
  });
}

function derivePacingProfile({ canon, beats, overallEnergy }) {
  const raw = `${normalizeText(canon?.action_arc?.pacing)} ${normalizeText(overallEnergy)}`.toLowerCase();
  if (LOW_ENERGY_PATTERN.test(raw)) return "slow";
  if (HIGH_ENERGY_PATTERN.test(raw) || safeArray(beats).length >= 8) return "high";
  return "balanced";
}

function getShotCountRange(pacingProfile) {
  if (pacingProfile === "high") return { min: 8, max: 10 };
  if (pacingProfile === "slow") return { min: 5, max: 6 };
  return { min: 6, max: 8 };
}

function formatPromptTimecode(seconds) {
  const clamped = Math.max(0, Number(seconds || 0));
  const wholeMinutes = Math.floor(clamped / 60);
  const remainder = clamped - wholeMinutes * 60;
  return `${String(wholeMinutes).padStart(2, "0")}:${remainder
    .toFixed(1)
    .padStart(4, "0")}`;
}

function buildPromptShot(beat, index, beats) {
  const shot = {
    shot: index + 1,
    timecode: `${formatPromptTimecode(beat.start_sec)} — ${formatPromptTimecode(beat.end_sec)}`,
    duration_sec: Number((beat.end_sec - beat.start_sec).toFixed(1)),
    type: toSentence(beat.shot_type, "premium shot"),
    description: toSentence(beat.action),
    lens: toSentence(beat.lens, "premium prime"),
    camera: toSentence(beat.camera),
    movement: toSentence(beat.motion),
    audio_sync: toSentence(beat.audio_cue),
    change_from_previous:
      index === 0 ? "opening frame lock" : toSentence(beat.change_from_previous),
    continuity: toSentence(beat.continuity_note),
  };

  const visibleCause = toSentence(beat.visible_cause);
  if (visibleCause) {
    shot.visible_cause = visibleCause;
  }

  if (index < safeArray(beats).length - 1) {
    shot.transition_to_next = toSentence(beat.transition_to_next);
  }

  return shot;
}

function pickBucket(text, buckets) {
  const normalized = normalizeText(text).toLowerCase();
  return buckets.find((bucket) => normalized.includes(bucket)) || "";
}

function getDistinctnessSignals(beat) {
  const shotType = normalizeText(beat?.shot_type).toLowerCase();
  const camera = normalizeText(beat?.camera).toLowerCase();
  const motion = normalizeText(beat?.motion).toLowerCase();
  const lens = normalizeText(beat?.lens).toLowerCase();
  const transition = normalizeText(beat?.transition_to_next).toLowerCase();

  return {
    shot_type: shotType,
    lens,
    angle: pickBucket(`${shotType} ${camera}`, ANGLE_BUCKETS),
    movement: pickBucket(`${camera} ${motion}`, MOVEMENT_BUCKETS),
    framing: pickBucket(`${shotType} ${camera} ${lens}`, FRAMING_BUCKETS),
    transition,
  };
}

function countDistinctnessDifferences(previousBeat, currentBeat) {
  const previousSignals = getDistinctnessSignals(previousBeat);
  const currentSignals = getDistinctnessSignals(currentBeat);
  let differences = 0;

  if (
    previousSignals.shot_type &&
    currentSignals.shot_type &&
    previousSignals.shot_type !== currentSignals.shot_type
  ) {
    differences += 1;
  }

  if (previousSignals.lens && currentSignals.lens && previousSignals.lens !== currentSignals.lens) {
    differences += 1;
  }

  if (
    previousSignals.angle &&
    currentSignals.angle &&
    previousSignals.angle !== currentSignals.angle
  ) {
    differences += 1;
  }

  if (
    previousSignals.movement &&
    currentSignals.movement &&
    previousSignals.movement !== currentSignals.movement
  ) {
    differences += 1;
  }

  if (
    previousSignals.framing &&
    currentSignals.framing &&
    previousSignals.framing !== currentSignals.framing
  ) {
    differences += 1;
  }

  if (
    previousSignals.transition &&
    currentSignals.transition &&
    previousSignals.transition !== currentSignals.transition
  ) {
    differences += 1;
  }

  return differences;
}

function buildCompatibilityCanon({ canon, planningContext, constraintAudit }) {
  const subjectName = normalizeText(canon?.subject?.name || canon?.subject_name, "the featured dish");
  const beats = safeArray(canon?.beats).map(normalizeBeat);
  const actionArc = {
    summary: normalizeText(canon?.action_arc?.summary),
    hook: normalizeText(canon?.action_arc?.hook),
    pacing: normalizeText(canon?.action_arc?.pacing),
    goal: normalizeText(canon?.action_arc?.goal || canon?.business_objective),
    bite_human_framing: normalizeText(
      canon?.action_arc?.bite_human_framing ||
        canon?.human_framing ||
        canon?.direction_fields?.bite_human_framing
    ),
    realism_lock: normalizeText(canon?.action_arc?.realism_lock),
    end_state_requirement: normalizeText(
      canon?.action_arc?.end_state_requirement || canon?.end_state
    ),
  };
  const trendTranslation = uniqueStrings(
    canon?.trend_informed_staging ||
      canon?.trend_translation ||
      canon?.brief?.trend_translation ||
      []
  );
  const continuityLocks = uniqueStrings(canon?.continuity_locks || []);
  const visualRiskLocks = uniqueStrings(
    safeArray(planningContext?.imageAnalysis?.visual_risks || []).map((risk) =>
      normalizeText(risk) ? `Avoid ${normalizeText(risk).toLowerCase()}.` : null
    )
  );
  const realismLocks = uniqueStrings([
    ...safeArray(canon?.realism_locks || []),
    ...visualRiskLocks,
  ]);
  const policyProfile = planningContext?.policyProfile || {};
  const hardLocks = buildBaseHardLocks({
    subjectName,
    policyProfile,
    continuityLocks,
    realismLocks,
    extraLocks: canon?.hard_locks,
  });
  const cameraLanguage = normalizeText(canon?.camera_language);
  const styleLanguage = normalizeText(canon?.style_language);
  const audioDirection = normalizeText(canon?.audio_direction || canon?.audio);
  const optimizationPolicy = normalizeText(
    canon?.optimization_policy,
    planningContext?.optimizationPolicy
  );
  const creativeMode = normalizeText(
    canon?.creative_mode,
    planningContext?.selectedCreativeModeLabel || "Creative Director"
  );
  const restaurantContext = normalizeText(
    canon?.restaurant_context,
    planningContext?.restaurantContextSnapshot?.summary
  );
  const businessObjective = normalizeText(
    actionArc.goal,
    planningContext?.priorAnswers?.business_objective || "Drive a restaurant action"
  );
  const productionTarget = normalizeText(
    canon?.production_target,
    canon?.style_language
  );
  const expansionPolicy = normalizeText(
    canon?.expansion_policy,
    "Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting."
  );
  const motionIntensity = normalizeText(
    canon?.motion_intensity,
    deriveMotionIntensity(actionArc, beats)
  );
  const overallEnergy = deriveOverallEnergy({ canon, actionArc });
  const transitionRules = deriveTransitionRules({ canon, overallEnergy });
  const pacingProfile = derivePacingProfile({
    canon,
    beats,
    overallEnergy,
  });
  const rawFirstFrameBinding = normalizeText(canon?.first_frame_binding);
  const firstFrameBinding = /\bfirst[- ]frame\b/i.test(rawFirstFrameBinding)
    ? rawFirstFrameBinding
    : DEFAULT_FIRST_FRAME_BINDING;
  const defaultStateAnchor = inferStateAnchor({
    subjectName,
    platingStyle: canon?.subject?.plating_style,
    restaurantName: planningContext?.restaurantContextSnapshot?.restaurant_name,
  });
  const primaryMotionMotif = normalizeText(
    canon?.primary_motion_motif ||
      canon?.direction_fields?.primary_motion_motif ||
      planningContext?.imageAnalysis?.plausible_motion_moments?.[0],
    `keep the same ${subjectName.toLowerCase()} visually continuous`
  );
  const humanInteractionMode = normalizeActorVisibility(
    canon?.human_interaction_mode || canon?.direction_fields?.human_interaction_mode,
    actionArc.bite_human_framing
      ? "mouth_only"
      : policyProfile?.hands_only
        ? "hands_only"
        : "none"
  );
  const visibleCauseRule = normalizeText(
    canon?.visible_cause_rule || canon?.direction_fields?.visible_cause_rule,
    DEFAULT_VISIBLE_CAUSE_RULE
  );
  const normalizedBeats = beats.map((beat) => ({
    ...beat,
    visible_cause: normalizeText(
      beat.visible_cause,
      inferVisibleCause({
        action: beat.action,
        motion: beat.motion,
        actorVisibility: beat.actor_visibility,
      })
    ),
    state_anchor: normalizeText(
      beat.state_anchor,
      inferStateAnchor({
        subjectName,
        platingStyle: canon?.subject?.plating_style,
        restaurantName: planningContext?.restaurantContextSnapshot?.restaurant_name,
        continuityNote: beat.continuity_note || defaultStateAnchor,
      })
    ),
  }));

  return {
    ...canon,
    compiler_version: normalizeText(canon?.compiler_version),
    planner_version: normalizeText(canon?.planner_version),
    clip_mode: normalizeText(canon?.clip_mode),
    first_frame_binding: firstFrameBinding,
    optimization_policy: optimizationPolicy,
    creative_mode: creativeMode,
    restaurant_context: restaurantContext,
    subject: {
      name: subjectName,
      dish_type: normalizeText(canon?.subject?.dish_type, subjectName),
      plating_style: normalizeText(canon?.subject?.plating_style, "restaurant plating"),
      restaurant_name: normalizeText(
        canon?.subject?.restaurant_name,
        planningContext?.restaurantContextSnapshot?.restaurant_name
      ),
      texture_signals: uniqueStrings(canon?.subject?.texture_signals || []),
    },
    continuity_locks: continuityLocks,
    realism_locks: realismLocks,
    action_arc: actionArc,
    camera_language: cameraLanguage,
    style_language: styleLanguage,
    audio_direction: audioDirection,
    concept: normalizeText(
      canon?.concept,
      `Open on the exact first frame, push one coherent ${primaryMotionMotif.toLowerCase()} story, then land a short premium resolve.`
    ),
    overall_energy: overallEnergy,
    transition_rules: transitionRules,
    primary_motion_motif: primaryMotionMotif,
    human_interaction_mode: humanInteractionMode,
    visible_cause_rule: visibleCauseRule,
    hero_return_max_sec: clampNumber(canon?.hero_return_max_sec, 0.5, 1.5, 1),
    pacing_profile: pacingProfile,
    beats: normalizedBeats,
    end_state: normalizeText(canon?.end_state),
    constraint_audit: normalizeConstraintAudit(
      canon?.constraint_audit || constraintAudit
    ),
    needs_clarification: Boolean(canon?.needs_clarification),
    clarification_reason: normalizeText(canon?.clarification_reason) || null,
    hard_locks: hardLocks,
    motion_intensity: motionIntensity,
    escalation_level: clampNumber(
      canon?.escalation_level,
      1,
      3,
      deriveEscalationLevel(beats, actionArc)
    ),
    render_strategy: SEEDANCE_RENDER_STRATEGY,
    brief: {
      optimization_policy: optimizationPolicy,
      creative_mode: creativeMode,
      restaurant_context: restaurantContext,
      business_objective: businessObjective,
      production_target: productionTarget,
      expansion_policy: expansionPolicy,
      trend_translation: trendTranslation,
    },
    camera_plan: deriveCameraPlan(beats, cameraLanguage),
    style: {
      visual_finish: styleLanguage,
      realism_lock: uniqueStrings(realismLocks).join("; "),
      brand_tone_pressure: normalizeText(
        canon?.brand_tone_pressure,
        planningContext?.restaurantContextSnapshot?.brand_voice
      ),
      production_style: normalizeText(
        canon?.production_style,
        safeArray(planningContext?.rankedStrategies)[0]?.label
      ),
    },
    audio: audioDirection,
    direction_fields: canon?.direction_fields || {
      latest_direction: normalizeText(planningContext?.userIntentContract?.explicit_wants?.[0]),
      pacing: actionArc.pacing,
      bite_human_framing: actionArc.bite_human_framing || null,
      realism_lock: uniqueStrings(realismLocks).join("; "),
      end_state_requirement: normalizeText(canon?.end_state),
      brand_tone_pressure: normalizeText(planningContext?.restaurantContextSnapshot?.brand_voice),
      camera_preference: cameraLanguage,
      realism_requested: /\b(?:real|realistic|authentic|plausible)\b/i.test(
        `${styleLanguage} ${uniqueStrings(realismLocks).join(" ")}`
      ),
      concept: normalizeText(canon?.concept),
      overall_energy: overallEnergy,
      transition_rules: transitionRules,
      hero_return_max_sec: clampNumber(canon?.hero_return_max_sec, 0.5, 1.5, 1),
      primary_motion_motif: primaryMotionMotif,
      human_interaction_mode: humanInteractionMode,
      visible_cause_rule: visibleCauseRule,
    },
  };
}

function buildValidationError(code, message, path = null) {
  return {
    code,
    message: normalizeText(message),
    path: normalizeText(path) || null,
  };
}

function validateBeatTimings(beats) {
  const errors = [];
  if (beats.length === 0) {
    errors.push(buildValidationError("schema_invalid", "The canon must include at least one beat.", "beats"));
    return errors;
  }

  let previousEnd = null;
  beats.forEach((beat, index) => {
    if (!Number.isFinite(beat.start_sec) || !Number.isFinite(beat.end_sec)) {
      errors.push(
        buildValidationError(
          "schema_invalid",
          "Every beat must include numeric start and end seconds.",
          `beats.${index}`
        )
      );
      return;
    }
    if (beat.end_sec <= beat.start_sec) {
      errors.push(
        buildValidationError(
          "timing_invalid",
          "Every beat must end after it starts.",
          `beats.${index}`
        )
      );
    }
    if (index === 0 && beat.start_sec !== 0) {
      errors.push(
        buildValidationError(
          "timing_invalid",
          "The first beat must start at 0.0 seconds.",
          `beats.${index}.start_sec`
        )
      );
    }
    if (previousEnd !== null && beat.start_sec !== previousEnd) {
      errors.push(
        buildValidationError(
          "timing_invalid",
          "Beat timings must be contiguous and monotonic.",
          `beats.${index}.start_sec`
        )
      );
    }
    previousEnd = beat.end_sec;
  });

  if (beats.at(-1)?.end_sec !== 9) {
    errors.push(
      buildValidationError(
        "timing_invalid",
        "The final beat must end at exactly 9.0 seconds.",
        `beats.${beats.length - 1}.end_sec`
      )
    );
  }

  return errors;
}

function extractMotifKeywords(value) {
  return uniqueStrings(
    normalizeText(value)
      .toLowerCase()
      .split(/[^a-z0-9]+/g)
      .filter((token) => token.length >= 4)
  ).filter((token) => !["with", "from", "into", "while", "same", "keep"].includes(token));
}

function beatMentionsMotif(beat, motifKeywords) {
  const haystack = `${normalizeText(beat?.action)} ${normalizeText(beat?.motion)} ${normalizeText(
    beat?.visible_cause
  )} ${normalizeText(beat?.state_anchor)}`.toLowerCase();
  return motifKeywords.some((keyword) => haystack.includes(keyword));
}

function hasConcreteRealismLock(lockText) {
  const normalized = normalizeText(lockText);
  if (!normalized) return false;
  if (GENERIC_REALISM_LOCK_PATTERN.test(normalized)) return false;
  return /\b(ingredient|dish|plating|prop|restaurant|hand|mouth|utensil|heat|steam|scale|geometry|screen direction|first frame|same|visible cause|physically plausible|ingredient-true)\b/i.test(
    normalized
  );
}

function validateContinuityAndRealism({ canon }) {
  const errors = [];
  const realismLockText = safeArray(canon?.realism_locks);
  if (realismLockText.length === 0 || !realismLockText.some(hasConcreteRealismLock)) {
    errors.push(
      buildValidationError(
        "realism_generic_lock",
        "The canon must include at least one concrete realism lock tied to visible cause, ingredients, or continuity.",
        "seedance_planning_canon.realism_locks"
      )
    );
  }

  const motifKeywords = extractMotifKeywords(canon?.primary_motion_motif);
  const middleBeats = safeArray(canon?.beats).slice(1, -1);
  const middleFoodMotionBeats = middleBeats.filter((beat) => {
    const combined = [
      normalizeText(beat?.action),
      normalizeText(beat?.motion),
      normalizeText(beat?.visible_cause),
    ]
      .join(" ")
      .toLowerCase();
    return (
      HAND_DRIVEN_ACTION_PATTERN.test(combined) ||
      BITE_ACTION_PATTERN.test(combined) ||
      NATURAL_CAUSE_PATTERN.test(combined)
    );
  });
  if (motifKeywords.length > 0 && middleFoodMotionBeats.length > 1) {
    const motifMatches = middleFoodMotionBeats.filter((beat) =>
      beatMentionsMotif(beat, motifKeywords)
    ).length;
    if (motifMatches < middleFoodMotionBeats.length - 1) {
      errors.push(
        buildValidationError(
          "continuity_motif_drift",
          "The middle food-motion beats must stay centered on one coherent physical motion motif even when the camera treatment changes aggressively.",
          "seedance_planning_canon.beats"
        )
      );
    }
  }

  safeArray(canon?.beats).forEach((beat, index) => {
    const actionText = normalizeText(beat?.action);
    const motionText = normalizeText(beat?.motion);
    const causeText = normalizeText(beat?.visible_cause);
    const continuityText = normalizeText(beat?.continuity_note);
    const stateAnchor = normalizeText(beat?.state_anchor);
    const actorVisibility = normalizeActorVisibility(beat?.actor_visibility);
    const combined = `${actionText} ${motionText} ${causeText} ${continuityText} ${stateAnchor}`;

    if (!stateAnchor) {
      errors.push(
        buildValidationError(
          "continuity_state_anchor_missing",
          "Every beat must explain the same-dish and same-plating state anchor.",
          `seedance_planning_canon.beats.${index}.state_anchor`
        )
      );
    }

    if (!causeText) {
      errors.push(
        buildValidationError(
          "realism_visible_cause_missing",
          "Every beat with motion must include a visible cause, even when the cause is only camera movement or heat.",
          `seedance_planning_canon.beats.${index}.visible_cause`
        )
      );
    }

    if (BITE_ACTION_PATTERN.test(combined) && actorVisibility !== "mouth_only") {
      errors.push(
        buildValidationError(
          "realism_visibility_mismatch",
          "Any bite beat must use actor_visibility mouth_only.",
          `seedance_planning_canon.beats.${index}.actor_visibility`
        )
      );
    }

    if (
      HAND_DRIVEN_ACTION_PATTERN.test(combined) &&
      actorVisibility === "none" &&
      !NATURAL_CAUSE_PATTERN.test(causeText) &&
      !CAMERA_ONLY_MOTION_PATTERN.test(causeText)
    ) {
      errors.push(
        buildValidationError(
          "realism_visibility_mismatch",
          "Food movement that needs a hand or utensil cannot hide the causal actor.",
          `seedance_planning_canon.beats.${index}`
        )
      );
    }

    if (IMPOSSIBLE_MOTION_PATTERN.test(combined)) {
      errors.push(
        buildValidationError(
          "realism_impossible_motion",
          "The canon cannot imply invisible pickup, floating food, or impossible transformations.",
          `seedance_planning_canon.beats.${index}`
        )
      );
    }
  });

  return errors;
}

function validateShotCountProfile({ canon }) {
  const errors = [];
  const pacingProfile = derivePacingProfile({
    canon,
    beats: canon?.beats,
    overallEnergy: canon?.overall_energy,
  });
  const { min, max } = getShotCountRange(pacingProfile);
  const beatCount = safeArray(canon?.beats).length;

  if (beatCount < min || beatCount > max) {
    errors.push(
      buildValidationError(
        "shot_count_profile_mismatch",
        `The ${pacingProfile} pacing profile must use ${min}-${max} shots in a 9.0 second clip.`,
        "seedance_planning_canon.beats"
      )
    );
  }

  return errors;
}

function validateTransitionsAndDistinctness({ canon }) {
  const errors = [];
  const beats = safeArray(canon?.beats);
  const transitionStyle = normalizeText(canon?.transition_rules?.style).toLowerCase();
  const repeatedTransitions = new Map();

  beats.forEach((beat, index) => {
    const isFinalBeat = index === beats.length - 1;
    const changeFromPrevious = normalizeText(beat?.change_from_previous);
    const transitionToNext = normalizeText(beat?.transition_to_next);

    if (index > 0 && !changeFromPrevious) {
      errors.push(
        buildValidationError(
          "shot_distinctness_broken",
          "Every beat after the opening must explain the concrete visual change from the prior shot.",
          `seedance_planning_canon.beats.${index}.change_from_previous`
        )
      );
    }

    if (index > 0 && GENERIC_CHANGE_PATTERN.test(changeFromPrevious)) {
      errors.push(
        buildValidationError(
          "shot_distinctness_broken",
          "The beat change cannot be just a tighter version of the same shot.",
          `seedance_planning_canon.beats.${index}.change_from_previous`
        )
      );
    }

    if (!isFinalBeat && !transitionToNext) {
      errors.push(
        buildValidationError(
          "transition_missing",
          "Every non-final beat must declare its transition_to_next.",
          `seedance_planning_canon.beats.${index}.transition_to_next`
        )
      );
    }

    if (!isFinalBeat && transitionToNext) {
      repeatedTransitions.set(
        transitionToNext.toLowerCase(),
        (repeatedTransitions.get(transitionToNext.toLowerCase()) || 0) + 1
      );
    }

    if (index === 0) return;

    const distinctnessDifferences = countDistinctnessDifferences(beats[index - 1], beat);
    if (distinctnessDifferences < 2) {
      errors.push(
        buildValidationError(
          "shot_distinctness_broken",
          "Each adjacent shot pair must differ in at least two meaningful visual ways, not just zoom or crop.",
          `seedance_planning_canon.beats.${index}`
        )
      );
    }
  });

  if (/\bmix|mixed|varied|creative\b/i.test(transitionStyle)) {
    const nonFinalCount = Math.max(0, beats.length - 1);
    const repetitionThreshold = Math.max(4, Math.ceil(nonFinalCount * 0.75));
    for (const [transition, count] of repeatedTransitions.entries()) {
      if (transition && count >= repetitionThreshold) {
        errors.push(
          buildValidationError(
            "transition_repetition_generic",
            "Mixed transition grammar cannot repeat the same generic transition across most beats.",
            "seedance_planning_canon.transition_rules"
          )
        );
        break;
      }
    }
  }

  return errors;
}

function validateHeroReturnTiming({ canon }) {
  const errors = [];
  const heroReturnMaxSec = clampNumber(canon?.hero_return_max_sec, 0.5, 1.5, 1);
  const beats = safeArray(canon?.beats);
  let totalHeroReturnDuration = 0;

  beats.forEach((beat, index) => {
    const combined = [
      normalizeText(beat?.action),
      normalizeText(beat?.shot_type),
      normalizeText(beat?.continuity_note),
      normalizeText(beat?.camera),
    ].join(" ");

    if (!HERO_RETURN_PATTERN.test(combined)) {
      return;
    }

    totalHeroReturnDuration += Number(beat.end_sec || 0) - Number(beat.start_sec || 0);

    if (Number(beat.end_sec || 0) - Number(beat.start_sec || 0) > heroReturnMaxSec) {
      errors.push(
        buildValidationError(
          "hero_return_too_long",
          `No explicit hero return beat may last longer than ${heroReturnMaxSec.toFixed(1)} seconds.`,
          `seedance_planning_canon.beats.${index}`
        )
      );
    }
  });

  if (totalHeroReturnDuration > heroReturnMaxSec) {
    errors.push(
      buildValidationError(
        "hero_return_too_long",
        `All explicit hero returns combined must stay within ${heroReturnMaxSec.toFixed(1)} seconds.`,
        "seedance_planning_canon.beats"
      )
    );
  }

  return errors;
}

function promptContainsRawSignal(prompt, values) {
  const normalizedPrompt = normalizeText(prompt).toLowerCase();

  return uniqueStrings(values)
    .filter((value) => value.length >= 8)
    .some((value) => normalizedPrompt.includes(value.toLowerCase()));
}

function buildHardBanClauses(canon) {
  const clauses = [
    "no readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text",
  ];
  const hardLockText = safeArray(canon?.hard_locks).join(" ").toLowerCase();

  if (/\bbelow the nose\b|\bmouth enters the shot\b|\bno visible faces\b/i.test(hardLockText)) {
    clauses.push("no visible faces, eyes, or full heads");
  }

  if (/\bnot identifiable\b/i.test(hardLockText)) {
    clauses.push("keep any diner moment not identifiable");
  }

  if (/\bhands and forearms only\b/i.test(hardLockText)) {
    clauses.push("hands and forearms only when human interaction is needed");
  }

  clauses.push("do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations");
  clauses.push("no extra hands appearing without purpose");
  clauses.push("no discontinuity in the hero dish, plate, or setting");

  return clauses;
}

function normalizeCreativeModeId(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (!normalized) return null;
  if (CREATIVE_MODE_LABEL_TO_ID.has(normalized)) {
    return CREATIVE_MODE_LABEL_TO_ID.get(normalized) || null;
  }

  const canonical = normalized.replace(/[^a-z0-9]+/g, "_");
  if (CREATIVE_MODE_ID_TO_LABEL.has(canonical)) {
    return canonical;
  }

  return null;
}

function creativeModeLabelFromId(value) {
  const normalized = normalizeCreativeModeId(value);
  return normalized ? CREATIVE_MODE_ID_TO_LABEL.get(normalized) || null : null;
}

function buildLegacyBeatWindowPairs(modeId) {
  if (modeId === "punchy_fast" || modeId === "trend_chasing") {
    return [
      [0.0, 0.8],
      [0.8, 1.6],
      [1.6, 2.5],
      [2.5, 3.5],
      [3.5, 4.7],
      [4.7, 5.9],
      [5.9, 7.2],
      [7.2, 9.0],
    ];
  }

  if (modeId === "luxe_premium") {
    return [
      [0.0, 1.8],
      [1.8, 3.4],
      [3.4, 5.1],
      [5.1, 6.9],
      [6.9, 9.0],
    ];
  }

  if (modeId === "asmr_texture") {
    return [
      [0.0, 1.3],
      [1.3, 2.7],
      [2.7, 4.2],
      [4.2, 5.7],
      [5.7, 7.2],
      [7.2, 9.0],
    ];
  }

  if (modeId === "heat_action") {
    return [
      [0.0, 1.1],
      [1.1, 2.4],
      [2.4, 3.8],
      [3.8, 5.2],
      [5.2, 6.9],
      [6.9, 9.0],
    ];
  }

  return [
    [0.0, 1.2],
    [1.2, 2.6],
    [2.6, 4.0],
    [4.0, 5.5],
    [5.5, 7.0],
    [7.0, 9.0],
  ];
}

function paraphraseLegacyTrendSignal(value) {
  const normalized = normalizeText(value);
  const lower = normalized.toLowerCase();

  if (!lower) return "";
  if (lower.includes("hero plate lock-off")) return "disciplined hero plate hold";
  if (lower.includes("clean reveal motion")) return "clean reveal continuity";
  if (
    lower.includes("rapid hook") ||
    lower.includes("under one second") ||
    lower.includes("rapid appetite hook")
  ) {
    return "sub-one-second hook";
  }
  if (lower.includes("tight cheese reveal")) return "clean cheese-lift reveal";
  if (lower.includes("impact-led open")) return "impact-first opening";
  if (lower.includes("dynamic angle changes")) return "bold angle progression";
  if (lower.includes("scroll-stopping first half-second")) {
    return "instant stop-scroll opening";
  }
  if (lower.includes("tight macro angle changes")) {
    return "tight tactile angle progression";
  }

  return normalized;
}

function buildLegacyPromptAdapter(canon) {
  const subjectName = normalizeText(
    canon?.subject?.name || canon?.subject?.dish_type,
    "the featured dish"
  );

  return {
    optimizationPolicy: normalizeText(
      canon?.optimization_policy,
      DEFAULT_OPTIMIZATION_POLICY
    ),
    selectedCreativeModeId:
      normalizeCreativeModeId(canon?.creative_mode) ||
      normalizeCreativeModeId(canon?.brief?.creative_mode) ||
      "surprise_me",
    selectedCreativeMode:
      normalizeText(canon?.creative_mode || canon?.brief?.creative_mode) ||
      "Surprise Me",
    restaurantContextSummary: normalizeText(
      canon?.restaurant_context || canon?.brief?.restaurant_context,
      "Use a plausible restaurant setting only."
    ),
    imageAnalysis: {
      subject_name: subjectName,
      dish_type: normalizeText(canon?.subject?.dish_type, subjectName),
      texture_signals: uniqueStrings([
        ...safeArray(canon?.subject?.texture_signals),
        ...safeArray(canon?.beats).map((beat) => normalizeText(beat?.sensory_goal)),
      ]),
      plausible_motion_moments: uniqueStrings([
        canon?.primary_motion_motif,
        canon?.direction_fields?.primary_motion_motif,
      ]),
      plating_style: normalizeText(canon?.subject?.plating_style, "restaurant plating"),
    },
    trendSignals: uniqueStrings(
      safeArray(
        canon?.brief?.trend_translation ||
          canon?.trend_translation ||
          canon?.trend_informed_staging ||
          []
      ).map(paraphraseLegacyTrendSignal)
    ),
    conceptSummary: normalizeText(
      canon?.action_arc?.summary || canon?.concept,
      "Maximize craveability while preserving restaurant conversion intent."
    ),
    creativeRefinement: normalizeText(canon?.direction_fields?.latest_direction),
    strategyLabel: normalizeText(
      canon?.creative_mode ||
        canon?.brief?.creative_mode ||
        canon?.style?.production_style,
      "Hero Reveal"
    ),
    businessObjective: normalizeText(
      canon?.action_arc?.goal || canon?.brief?.business_objective,
      "drive direct restaurant orders"
    ),
  };
}

function buildLegacyShotPlan({
  selectedCreativeModeId,
  imageAnalysis,
  strategyLabel,
  businessObjective,
}) {
  const beatWindows = buildLegacyBeatWindowPairs(selectedCreativeModeId);
  const subjectName = normalizeText(
    imageAnalysis?.subject_name || imageAnalysis?.dish_type,
    "the dish"
  );
  const topStrategy = normalizeText(strategyLabel, "Hero Reveal");
  const dominantTexture =
    safeArray(imageAnalysis?.texture_signals)[0] || "glossy texture";
  const motionMoment =
    safeArray(imageAnalysis?.plausible_motion_moments)[0] || "plausible plating motion";
  const objective = normalizeText(
    businessObjective,
    "drive direct restaurant orders"
  );

  return beatWindows.map(([start, end], index) => {
    const beatNumber = index + 1;
    const openingBeat = beatNumber === 1;
    const endingBeat = beatNumber === beatWindows.length;

    return {
      beat_id: `beat_${beatNumber}`,
      start_sec: roundTenth(start),
      end_sec: roundTenth(end),
      intent: openingBeat
        ? `Hook with a scroll-stopping reveal of ${subjectName.toLowerCase()}`
        : endingBeat
          ? `Resolve into a premium order-triggering hero hold for ${subjectName.toLowerCase()}`
          : `Escalate ${topStrategy.toLowerCase()} energy through ${motionMoment.toLowerCase()}`,
      camera: openingBeat
        ? "extreme macro hero angle"
        : endingBeat
          ? "tight premium hero push-in"
          : "dynamic close-up angle change",
      motion: openingBeat
        ? "snap into focus with immediate appetite payoff"
        : endingBeat
          ? "settle into a stable premium hold"
          : "controlled kinetic motion with clean continuity",
      sensory_goal: openingBeat
        ? dominantTexture
        : endingBeat
          ? "final warmth, gloss, and craveability lock"
          : `${dominantTexture} plus escalating sensory contrast`,
      conversion_role: openingBeat
        ? "hook"
        : endingBeat
          ? objective
          : "proof of quality and appetite momentum",
    };
  });
}

function renderLegacyBeatMap(shotPlan) {
  return safeArray(shotPlan)
    .map(
      (beat) =>
        `${beat.start_sec.toFixed(1)}-${beat.end_sec.toFixed(1)}s: ${toSentence(beat.intent)}. `
        + `Camera: ${toSentence(beat.camera)}. `
        + `Motion: ${toSentence(beat.motion)}. `
        + `Sensory goal: ${toSentence(beat.sensory_goal)}. `
        + `Conversion role: ${toSentence(beat.conversion_role)}.`
    )
    .join("\n");
}

function renderLegacySeedancePrompt(canon) {
  const promptAdapter = buildLegacyPromptAdapter(canon);
  const subjectName = normalizeText(
    promptAdapter.imageAnalysis?.subject_name || promptAdapter.imageAnalysis?.dish_type,
    "the featured dish"
  );
  const shotPlan = buildLegacyShotPlan(promptAdapter);
  const trendSignals =
    promptAdapter.trendSignals.slice(0, 5).join("; ") ||
    "internal premium food-ad playbook only";

  return [
    "Create one 9.0s 9:16 vertical restaurant billion-dollar food commercial from the provided first-frame image.",
    `Optimization policy: ${promptAdapter.optimizationPolicy}.`,
    `Dish continuity lock: the same ${subjectName.toLowerCase()}, same ingredients, same plating family, and same restaurant context across the full 9.0 seconds.`,
    `Concept summary: ${promptAdapter.conceptSummary}`,
    promptAdapter.creativeRefinement
      ? `Creative refinement note: ${toSentence(promptAdapter.creativeRefinement)}.`
      : "",
    "Premium production target: billion-dollar food-ad polish, intentional cinematic framing, precise sensory detail, and addictive pacing.",
    "Moderate expansion only from the first-frame image. Keep all invented motion plausible for this dish and setting.",
    `Trend signals: ${trendSignals}.`,
    "Beat map:",
    renderLegacyBeatMap(shotPlan),
    "Hard bans: no readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text.",
    "Hard bans: no visible faces, eyes, or full heads. Hands, forearms, and mouths only when interacting with food.",
    "Do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations.",
  ].filter(Boolean).join("\n");
}

export function compileSeedancePromptFromCanon(canon) {
  if (!canon || canon.needs_clarification) {
    return "";
  }

  if (normalizeText(canon?.render_strategy) !== SEEDANCE_RENDER_STRATEGY) {
    return "";
  }

  return renderLegacySeedancePrompt(canon);
}

export function validateSeedancePlanningResponse({ response, planningContext }) {
  const errors = [];
  const candidateConcepts = safeArray(response?.candidate_concepts).map(normalizeCandidateConcept);
  const selectedConcept = normalizeCandidateConcept(response?.selected_concept, 0);
  const constraintAudit = normalizeConstraintAudit(response?.constraint_audit);
  const topLevelNeedsClarification = Boolean(response?.needs_clarification);
  const rawCanon = response?.seedance_planning_canon;

  if (candidateConcepts.length === 0) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The planner must return at least one candidate concept.",
        "candidate_concepts"
      )
    );
  }

  if (!selectedConcept.id) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The planner must return a selected concept.",
        "selected_concept"
      )
    );
  }

  if (candidateConcepts.length > 0 && !candidateConcepts.some((concept) => concept.id === selectedConcept.id)) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The selected concept must also appear in candidate_concepts.",
        "selected_concept.id"
      )
    );
  }

  if (!rawCanon || typeof rawCanon !== "object") {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The planner must return a seedance_planning_canon object.",
        "seedance_planning_canon"
      )
    );
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      normalizedResponse: null,
    };
  }

  const canon = buildCompatibilityCanon({
    canon: rawCanon,
    planningContext,
    constraintAudit,
  });
  const finalNeedsClarification =
    topLevelNeedsClarification || Boolean(canon?.needs_clarification);

  if (canon.compiler_version !== SEEDANCE_COMPILER_VERSION) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        `The canon compiler_version must be ${SEEDANCE_COMPILER_VERSION}.`,
        "seedance_planning_canon.compiler_version"
      )
    );
  }

  if (canon.planner_version !== SEEDANCE_PLANNER_VERSION) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        `The canon planner_version must be ${SEEDANCE_PLANNER_VERSION}.`,
        "seedance_planning_canon.planner_version"
      )
    );
  }

  if (canon.clip_mode !== "single_clip_image_to_video") {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon clip_mode must be single_clip_image_to_video.",
        "seedance_planning_canon.clip_mode"
      )
    );
  }

  if (!/\bfirst[- ]frame\b/i.test(canon.first_frame_binding)) {
    errors.push(
      buildValidationError(
        "continuity_broken",
        "The canon must explicitly bind the provided first-frame image.",
        "seedance_planning_canon.first_frame_binding"
      )
    );
  }

  if (!canon.subject?.name || !canon.subject?.dish_type) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon must describe the hero dish subject.",
        "seedance_planning_canon.subject"
      )
    );
  }

  if (!canon.optimization_policy || !canon.creative_mode || !canon.restaurant_context) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon must include optimization_policy, creative_mode, and restaurant_context.",
        "seedance_planning_canon"
      )
    );
  }

  if (!canon.action_arc?.summary || !canon.action_arc?.pacing) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon must include an action arc summary and pacing.",
        "seedance_planning_canon.action_arc"
      )
    );
  }

  if (!canon.camera_language || !canon.style_language || !canon.audio_direction) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon must include camera_language, style_language, and audio_direction.",
        "seedance_planning_canon"
      )
    );
  }

  if (
    !canon.concept ||
    !canon.overall_energy ||
    !canon.transition_rules?.style ||
    !canon.primary_motion_motif ||
    !canon.human_interaction_mode ||
    !canon.visible_cause_rule
  ) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The canon must include concept, overall_energy, transition_rules, primary_motion_motif, human_interaction_mode, and visible_cause_rule.",
        "seedance_planning_canon"
      )
    );
  }

  if (canon.continuity_locks.length === 0) {
    errors.push(
      buildValidationError(
        "continuity_broken",
        "The canon must include at least one continuity lock.",
        "seedance_planning_canon.continuity_locks"
      )
    );
  }

  if (canon.realism_locks.length === 0) {
    errors.push(
      buildValidationError(
        "realism_broken",
        "The canon must include at least one realism lock.",
        "seedance_planning_canon.realism_locks"
      )
    );
  }

  const explicitWants = safeArray(planningContext?.userIntentContract?.explicit_wants);
  if (explicitWants.length > 0 && canon.constraint_audit.length === 0) {
    errors.push(
      buildValidationError(
        "schema_invalid",
        "The planner must return a constraint_audit for the important user instructions.",
        "constraint_audit"
      )
    );
  }

  const explicitWantsText = explicitWants.join(" ");
  const conflictingHumanVisibility =
    /\bvisible face\b|\bidentifiable face\b/i.test(explicitWantsText) &&
    /\bmouth only\b|\bnot identifiable\b|\bunidentifiable\b/i.test(explicitWantsText);
  if (conflictingHumanVisibility && !finalNeedsClarification) {
    errors.push(
      buildValidationError(
        "policy_conflict",
        "The planner must request clarification when the user asks for both a visible face and a not-identifiable bite.",
        "needs_clarification"
      )
    );
  }

  if (finalNeedsClarification) {
    if (!normalizeText(response?.clarification_reason || canon?.clarification_reason)) {
      errors.push(
        buildValidationError(
          "policy_conflict",
          "Clarification-required plans must include a clarification_reason.",
          "clarification_reason"
        )
      );
    }
  } else {
    if (canon.beats.length < 5) {
      errors.push(
        buildValidationError(
          "schema_invalid",
          "The canon must include at least 5 exact beats for a full production brief.",
          "seedance_planning_canon.beats"
        )
      );
    }
    errors.push(...validateBeatTimings(canon.beats));
    errors.push(...validateShotCountProfile({ canon }));
    errors.push(...validateContinuityAndRealism({ canon }));
    errors.push(...validateTransitionsAndDistinctness({ canon }));
    errors.push(...validateHeroReturnTiming({ canon }));
  }

  const normalizedResponse = {
    candidate_concepts: candidateConcepts.slice(0, 3),
    selected_concept: selectedConcept,
    constraint_audit: canon.constraint_audit,
    needs_clarification: finalNeedsClarification,
    clarification_reason:
      normalizeText(response?.clarification_reason || canon?.clarification_reason) || null,
    seedance_planning_canon: {
      ...canon,
      needs_clarification: finalNeedsClarification,
      clarification_reason:
        normalizeText(response?.clarification_reason || canon?.clarification_reason) || null,
    },
  };

  if (errors.length === 0 && !finalNeedsClarification) {
    const prompt = compileSeedancePromptFromCanon(normalizedResponse.seedance_planning_canon);
    const trendPatterns = safeArray(planningContext?.trendSnapshot?.patterns);
    const performanceSignals = safeArray(planningContext?.performancePriors).map((prior) =>
      normalizeText(prior?.signal)
    );

    if (promptContainsRawSignal(prompt, trendPatterns) || promptContainsRawSignal(prompt, performanceSignals)) {
      errors.push(
        buildValidationError(
          "provider_prompt_leak",
          "The provider prompt is leaking raw trend or performance-prior language instead of paraphrased staging.",
          "seedance_planning_canon"
        )
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    normalizedResponse: errors.length === 0 ? normalizedResponse : null,
  };
}

export function buildSeedanceGenerationPackage({
  planningCanon,
  selectedConcept,
  userIntentContract,
}) {
  const mainPrompt = compileSeedancePromptFromCanon(planningCanon);
  if (!mainPrompt) {
    return null;
  }

  return {
    compiler_version: planningCanon.compiler_version,
    planner_version: planningCanon.planner_version,
    render_strategy: SEEDANCE_RENDER_STRATEGY,
    main_prompt: mainPrompt,
    negative_constraints: uniqueStrings(planningCanon.hard_locks || []),
    continuity_constraints: uniqueStrings([
      planningCanon.first_frame_binding,
      planningCanon.primary_motion_motif,
      planningCanon.visible_cause_rule,
      ...(planningCanon.continuity_locks || []),
      ...(planningCanon.realism_locks || []),
    ]),
    caption_direction: normalizeText(
      userIntentContract?.explicit_wants?.[0],
      `Keep the caption focused on ${normalizeText(
        planningCanon?.subject?.name,
        "the dish"
      ).toLowerCase()} and the restaurant action.`
    ),
    hook_strategy: normalizeText(selectedConcept?.hook_strategy),
    posting_angle: normalizeText(
      selectedConcept?.conversion_emphasis,
      planningCanon?.brief?.business_objective
    ),
    why_this_concept: normalizeText(selectedConcept?.why_this_concept),
  };
}

export function buildShotPlanFromSeedanceCanon(planningCanon) {
  if (!planningCanon) {
    return [];
  }

  return buildLegacyShotPlan(buildLegacyPromptAdapter(planningCanon));
}

export function buildConceptSummaryFromSeedanceCanon({
  planningCanon,
  selectedConcept,
  restaurantContextSnapshot,
}) {
  const restaurantName = normalizeText(
    restaurantContextSnapshot?.restaurant_name,
    "your restaurant"
  );
  return normalizeText(
    planningCanon?.action_arc?.summary,
    selectedConcept?.summary || `Premium restaurant reel concept for ${restaurantName}.`
  );
}

export function isCurrentSeedanceAgenticCanon({ canon, generationPackage }) {
  return (
    normalizeText(canon?.compiler_version) === SEEDANCE_COMPILER_VERSION &&
    normalizeText(canon?.planner_version) === SEEDANCE_PLANNER_VERSION &&
    normalizeText(generationPackage?.compiler_version) === SEEDANCE_COMPILER_VERSION &&
    normalizeText(generationPackage?.planner_version) === SEEDANCE_PLANNER_VERSION &&
    normalizeText(generationPackage?.render_strategy) === SEEDANCE_RENDER_STRATEGY
  );
}

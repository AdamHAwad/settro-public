const PROMPT_SCHEMA_VERSION = 'settro.studio.prompt.v4';
export const DEFAULT_STUDIO_TEMPLATE_ID = 'chef_hands_prep';
const DEFAULT_PROVIDER_PROMPT_MAX_CHARS = 2400;
const DEFAULT_ATLAS_PROMPT_MAX_CHARS = 2400;
const MAIN_PROMPT_MAX_CHARS = 900;
const KLING_MULTI_SHOT_PROMPT_MAX_CHARS = 500;
const PROMPT_RECIPE_VERSION = 'appetite_v1';
const PSYCHOLOGY_OBJECTIVE = 'hunger_stimulation_and_dm_intent';
const EVIDENCE_PRIORITY = [
  'ready_to_eat',
  'consumption_simulation',
  'thermal_motion',
  'freshness_gloss',
  'vivid_realistic_color',
];
const NO_TEXT_RULE_SHORT = 'No readable text, letters, numbers, logos, watermarks, subtitles, captions, or UI.';
const NO_FACE_RULE_SHORT = 'No faces, eyes, or full heads; hands/forearms only when interacting with food.';

const BASE_CONSTRAINTS = {
  aspect_ratio: '9:16',
  duration_seconds: 9,
  clip_duration_seconds: 3,
  total_clips: 3,
  audio: 'none',
  subject_focus: 'food and plating only',
  human_visibility: 'hands_or_forearms_only',
  visible_faces: 'forbidden',
};

const BASE_NEGATIVE_TERMS = [
  'text',
  'letters',
  'numbers',
  'typography',
  'logo',
  'watermark',
  'subtitle',
  'caption',
  'signature',
  'brand mark',
  'poster',
  'menu board',
  'packaging text',
  'ui overlay',
  'human face',
  'portrait',
  'selfie',
  'visible eyes',
  'full human head',
  'crowd',
  'nudity',
  'gore',
  'cartoon',
  'low resolution',
  'flicker',
  'warped hands',
  'floating utensils',
  'floating ingredients',
  'unstable motion',
];

function hardCutTransition() {
  return {
    type: 'hard_cut',
    duration_ms: 0,
  };
}

function dissolveTransition(durationMs) {
  return {
    type: 'dissolve',
    duration_ms: durationMs,
  };
}

const TEMPLATE_LIBRARY = {
  chef_hands_prep: {
    id: 'chef_hands_prep',
    name: 'Chef Hands Prep',
    description: 'Hook with ready-to-eat cut reveal, prove craft with hands-only prep, then end on plated reward.',
    hero_action: 'Cut reveal -> prep transformation -> rapid pan-to-plate premium hold.',
    camera: ['top-down prep macro', 'table-level lateral track', 'hero push-in close-up'],
    lighting: ['soft key light', 'natural highlights on moisture', 'high contrast shadows'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Chef Hands Prep. Continuity: same dish, same ingredients, same kitchen, consistent lighting/color across shots. Goal: maximize hunger - warmth, steam wisps, glossy highlights, juicy/caramelized textures, crisp micro-detail. Composition: clean, uncluttered; keep the food centered and leave UI-safe space near edges. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only when touching food. No music direction. Filmic realism, stable motion, no flicker, no warped hands/utensils.',
    risk_flags: ['warped_hands', 'flicker', 'text_artifacts', 'floating_utensils', 'messy_background'],
    template_negative_terms: ['warped hands', 'flicker', 'floating utensils', 'messy background', 'text artifacts'],
    shots: [
      {
        shot_id: 'hook_ready_to_eat_cut',
        target_duration_seconds: 3.0,
        intent: 'Hook: hands-only cut reveal shows steam and juicy interior on the same finished dish',
        camera: 'tight macro push-in with rack focus on the cut seam',
        motion: 'slow micro-dolly that holds dish continuity',
        model_prompt: 'Shot 1/3, 3s. Hook: hands-only knife or fork breaks into the finished dish (from the reference) to reveal steam and juicy/glossy interior. Camera: tight macro push-in. Motion: slow micro-dolly with rack focus on the cut. Clean background. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'process_hands_prep',
        target_duration_seconds: 3.0,
        intent: 'Process: hands-only prep transform (chop/fold/toss) using the same ingredients',
        camera: 'table-level lateral track at knife-edge height',
        motion: 'rhythmic lateral move with clear transformation',
        model_prompt: 'Shot 2/3, 3s. Process: hands-only quick prep that matches the dish (chop herbs/veg, fold protein, toss seasoning). Camera: table-level lateral track. Motion: rhythmic, clean cuts; show transformation without clutter. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'reward_pan_to_plate_hold',
        target_duration_seconds: 3.0,
        intent: 'Reward: rapid pan-to-plate action resolves into premium plated hold with warmth',
        camera: 'tight hero push-in on final plate',
        motion: 'quick action resolves into steady hero hold',
        model_prompt: 'Shot 3/3, 3s. Payoff: rapid pan-to-plate - brief saute/stir, then plate the same dish and finish with a final garnish. Camera: hero close-up. Motion: quick action resolves into a steady premium hold with visible warmth/steam. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
  steam_sizzle_closeup: {
    id: 'steam_sizzle_closeup',
    name: 'Steam and Sizzle',
    description: 'Lead with texture macro, peak with heat bloom, finish on edible reveal and gloss hold.',
    hero_action: 'Macro seasoning melt -> steam bloom impact -> baste and reveal hot interior.',
    camera: ['extreme macro texture', 'surface-level action angle', 'stabilized hero close-up'],
    lighting: ['warm cinematic highlights', 'moody shadows', 'gloss emphasis on oils'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Steam and Sizzle. Continuity: same dish, same cookware, same setting, consistent color palette. Goal: intense sensory vividness - oil sheen, bubbling, steam movement, browned edges, moisture droplets. Composition: simple, food centered, leave edge UI-safe space. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only if interacting. No music direction. Filmic realism, stable camera, natural motion, no flicker, no warped hands.',
    risk_flags: ['flicker', 'overdone_steam', 'oil_splatter_artifacts', 'text_artifacts', 'uncanny_motion'],
    template_negative_terms: ['overdone steam', 'oil splatter artifacts', 'flicker', 'text artifacts', 'uncanny motion'],
    shots: [
      {
        shot_id: 'hook_macro_seasoning_melt',
        target_duration_seconds: 3.0,
        intent: 'Hook: macro seasoning lands and melts into glossy oil/butter texture',
        camera: 'extreme macro with shallow rack focus',
        motion: 'micro push-in with brief rack focus',
        model_prompt: 'Shot 1/3, 3s. Hook: extreme macro on glossy surface as seasoning lands and melts into oil/butter; tiny bubbles and highlights. Camera: ultra-macro with shallow depth and brief rack focus. Motion: micro push-in. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'process_heat_hit_steam_bloom',
        target_duration_seconds: 3.0,
        intent: 'Process: same food hits hot pan/grill with animated steam bloom and sizzle',
        camera: 'surface-level side angle near pan edge',
        motion: 'impact beat then slow steam expansion',
        model_prompt: 'Shot 2/3, 3s. Heat hit: the same food contacts a hot pan/grill; dramatic animated steam bloom and sizzling micro-splatter. Camera: surface-level side angle near pan edge. Motion: impact beat then slow-motion steam expansion. No text. No faces.',
        transition_to_next: dissolveTransition(80),
      },
      {
        shot_id: 'reward_baste_slice_reveal',
        target_duration_seconds: 3.0,
        intent: 'Reward: quick baste/glaze then slice or lift reveal with hot interior and steam wisps',
        camera: 'stabilized hero close-up',
        motion: 'controlled push into steady appetizing hold',
        model_prompt: 'Shot 3/3, 3s. Finish: quick baste/glaze for high gloss, then a clean slice or lift to reveal hot interior and steam wisps. Camera: stabilized hero close-up. Motion: controlled push to a steady hold on the appetizing reveal. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
  wok_toss_motion: {
    id: 'wok_toss_motion',
    name: 'Wok Toss Motion',
    description: 'Build tension with hot gloss, peak with toss arc, and resolve with plated bite-lift reward.',
    hero_action: 'Hot wok tension -> suspended toss arc -> clean landing and bite-lift hold.',
    camera: ['low pre-toss angle', 'tracking toss arc', 'finish-frame macro'],
    lighting: ['neutral key with edge rim', 'metallic highlight accents', 'vibrant color pop'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Wok Toss Motion. Continuity: same dish, same wok, same kitchen, consistent lighting/color. Goal: high-energy motion that stays appetizing - steam, gloss, fast arc, crisp land, final warmth. Composition: keep food in the center; minimal clutter; leave UI-safe edges. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only if cooking. No music direction. Filmic realism, controlled motion blur, no flicker, no warped hands, no floating utensils.',
    risk_flags: ['floating_ingredients', 'motion_blur_excess', 'warped_hands', 'flicker', 'text_artifacts'],
    template_negative_terms: ['floating ingredients', 'motion blur excess', 'warped hands', 'flicker', 'text artifacts'],
    shots: [
      {
        shot_id: 'hook_hot_wok_tension',
        target_duration_seconds: 3.0,
        intent: 'Hook: ingredients already hot and glossy as hands shake wok to build tension',
        camera: 'low side angle framing wok rim and ingredients',
        motion: 'subtle handheld energy without jitter',
        model_prompt: 'Shot 1/3, 3s. Hook: ingredients already hot and glossy in the wok; steam rises as hands shake the wok to build tension. Camera: low side angle framing wok rim. Motion: subtle handheld energy without jitter. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'process_suspended_toss_arc',
        target_duration_seconds: 3.0,
        intent: 'Process: same wok contents launch into clean suspended toss arc with steam trails',
        camera: 'tracking side pan following airborne ingredients',
        motion: 'fast arc capture with controlled blur and distinct composition',
        model_prompt: 'Shot 2/3, 3s. Peak: the same wok contents launch into a clean suspended toss arc with visible steam trails and controlled blur. Camera: tracking side pan following the airborne food. Motion: fast arc capture, no repeated composition. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'reward_land_plate_bite_lift',
        target_duration_seconds: 3.0,
        intent: 'Reward: clean landing and fast plate-up with glossy bite lift toward camera (no mouth)',
        camera: 'tight hero close-up',
        motion: 'lift resolves into steady hold showing texture and warmth',
        model_prompt: 'Shot 3/3, 3s. Payoff: food lands cleanly, then a fast plate-up; chopsticks or fork lift a glossy bite toward camera (no mouth). Camera: tight hero close-up. Motion: lift resolves into a steady hold showing texture and warmth/steam. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
  sauce_drizzle_finish: {
    id: 'sauce_drizzle_finish',
    name: 'Sauce Drizzle Finish',
    description: 'Open on ready plate geometry, highlight sauce viscosity, then end with cut/scoop reward hold.',
    hero_action: 'Ready plate hook -> thick ribbon drizzle -> garnish and cut/scoop hero.',
    camera: ['geometric top-down setup', 'side macro drizzle', 'micro-orbit hero'],
    lighting: ['clean studio softbox', 'specular highlights on sauce', 'balanced whites'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Sauce Drizzle Finish. Continuity: same dish/plate, same ingredients, same setting, consistent color palette. Goal: premium finishing cues - thick sauce viscosity, glossy highlights, warmth/steam, clean plating geometry. Composition: minimal clutter; keep plate centered; leave UI-safe edges. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only if finishing. No music direction. Filmic realism, stable camera, no flicker, no warped hands.',
    risk_flags: ['text_artifacts', 'overly_thin_sauce', 'warped_hands', 'flicker', 'messy_plate'],
    template_negative_terms: ['overly thin sauce', 'warped hands', 'flicker', 'messy plate', 'text artifacts'],
    shots: [
      {
        shot_id: 'hook_ready_plate_geometry',
        target_duration_seconds: 3.0,
        intent: 'Hook: ready-to-eat hero plate with gloss, crisp detail, and steam wisps',
        camera: 'top-down to 45-degree tilt',
        motion: 'slow tilt that locks clean plate geometry',
        model_prompt: 'Shot 1/3, 3s. Hook: hero plate already looks ready-to-eat; micro push-in across textures (crisp edges, glossy spots, steam wisps). Camera: top-down-to-45-degree tilt. Motion: slow tilt that locks the plate geometry. No text. No faces.',
        transition_to_next: dissolveTransition(100),
      },
      {
        shot_id: 'process_viscous_ribbon_pour',
        target_duration_seconds: 3.0,
        intent: 'Process: hands-only thick sauce ribbon pour with pooling and shine on same dish',
        camera: 'tight side macro on drizzle stream',
        motion: 'slow controlled sweep emphasizing thickness and gloss',
        model_prompt: 'Shot 2/3, 3s. Viscosity: hands-only pour a thick sauce ribbon onto the same dish; let it pool and shine. Camera: tight side macro on the falling stream. Motion: slow controlled sweep emphasizing thickness and gloss. No text. No faces.',
        transition_to_next: dissolveTransition(100),
      },
      {
        shot_id: 'reward_garnish_cut_hero_hold',
        target_duration_seconds: 3.0,
        intent: 'Reward: final herb garnish then clean cut/scoop reveal into premium still hold',
        camera: 'micro-orbit close-up that settles into hero frame',
        motion: 'micro-orbit settling into lock-off hero hold',
        model_prompt: 'Shot 3/3, 3s. Reward: final herb garnish drop, then a clean cut/scoop that reveals moist interior; end on a premium still. Camera: micro-orbit close-up settling into hero. Motion: orbit then lock-off hold with warmth/steam. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
  cheese_pull_stack: {
    id: 'cheese_pull_stack',
    name: 'Cheese Pull Stack',
    description: 'Max indulgence with molten reveal, long elastic pull peak, and glossy wrapped payoff hold.',
    hero_action: 'Open stack and steam release -> long pull -> wrap/set-down hero.',
    camera: ['stack reveal macro', 'stretch-point lock', 'hero close settle'],
    lighting: ['warm highlights', 'texture-first contrast', 'controlled background falloff'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Cheese Pull Stack. Continuity: same stacked dish, same melted cheese, same setting, consistent lighting/color. Goal: indulgence plus heat cues - steam, elastic strands, gooey gloss, crisp browned edges. Composition: clean, centered, leave UI-safe edges. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only when interacting. No music direction. Filmic realism, stable camera, no flicker, no warped hands, no plastic-looking cheese.',
    risk_flags: ['plastic_cheese', 'strand_breaking', 'warped_hands', 'flicker', 'text_artifacts'],
    template_negative_terms: ['plastic looking cheese', 'broken cheese strands', 'warped hands', 'flicker', 'text artifacts'],
    shots: [
      {
        shot_id: 'hook_stack_open_steam',
        target_duration_seconds: 3.0,
        intent: 'Hook: hands-only stack cut open with steam release and glistening melt layers',
        camera: 'macro center framing with shallow depth',
        motion: 'gentle push into molten seam',
        model_prompt: 'Shot 1/3, 3s. Hook: hands-only cut the stack open; steam escapes and cheese glistens between layers. Camera: macro center framing with shallow depth. Motion: gentle push-in to the molten seam. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'process_long_cheese_pull',
        target_duration_seconds: 3.0,
        intent: 'Process: one layer lifts into long smooth cheese pull with clear strands and warm shine',
        camera: 'focus lock on stretch point from side profile',
        motion: 'steady upward lift with controlled arc',
        model_prompt: 'Shot 2/3, 3s. Peak: lift one layer into a long, smooth cheese pull with clearly defined strands and warm shine. Camera: side profile with focus locked on the stretch point. Motion: steady upward lift with controlled arc. No text. No faces.',
        transition_to_next: dissolveTransition(80),
      },
      {
        shot_id: 'reward_wrap_setdown_hold',
        target_duration_seconds: 3.0,
        intent: 'Reward: twist/tear strand wraps back onto stack and ends in glossy hero hold',
        camera: 'tight hero close-up with shallow depth',
        motion: 'smooth set-down into still appetizing frame',
        model_prompt: 'Shot 3/3, 3s. Payoff: twist/tear the strand so it wraps back onto the stack; finish with a glossy hero hold showing texture and steam wisps. Camera: tight hero close-up. Motion: smooth set-down into still frame. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
  crumble_sprinkle_drop: {
    id: 'crumble_sprinkle_drop',
    name: 'Crumble and Sprinkle',
    description: 'Start with ready gloss base, add crisp particle rain, then finish with scoop contrast reward.',
    hero_action: 'Ready base hero -> topping texture rain -> glide and scoop payoff hold.',
    camera: ['base-lock setup', 'particle side profile', 'texture glide macro'],
    lighting: ['bright key with rim kick', 'particle-friendly contrast', 'color-accurate neutrals'],
    main_prompt: 'Create a coherent 3-shot vertical food reel (9s total, 3s each) using the provided first-frame image as reference. Template: Crumble and Sprinkle. Continuity: same dish, same toppings, same setting, consistent lighting/color. Goal: texture desire - crisp particle fall, contrast on glossy/soft base, freshness plus warmth cues. Composition: clean plating, food centered, leave UI-safe edges. Rules: no readable text/letters/numbers/logos/watermarks/subtitles/UI. No faces/eyes/full heads; hands/forearms only if topping. No music direction. Filmic realism, stable camera, no flicker, no warped hands, no floating crumbs.',
    risk_flags: ['floating_particles', 'messy_clutter', 'flicker', 'text_artifacts', 'warped_utensils'],
    template_negative_terms: ['floating particles', 'messy clutter', 'flicker', 'text artifacts', 'warped utensils'],
    shots: [
      {
        shot_id: 'hook_ready_base_gloss',
        target_duration_seconds: 3.0,
        intent: 'Hook: ready-to-eat base dish with visible gloss, moisture, and steam wisps',
        camera: 'clean overhead or 45-degree top-down frame',
        motion: 'slow settle-in to lock composition',
        model_prompt: 'Shot 1/3, 3s. Hook: ready-to-eat hero of the base dish with visible gloss/moisture and steam wisps; keep negative space clean. Camera: clean overhead or 45-degree top-down. Motion: slow settle-in to lock composition. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'process_texture_rain',
        target_duration_seconds: 3.0,
        intent: 'Process: hands-only crumble/sprinkle particle rain over same plate',
        camera: 'tight side profile with shallow depth',
        motion: 'slow-motion fall with sharp foreground separation',
        model_prompt: 'Shot 2/3, 3s. Texture rain: hands-only sprinkle crumbs/seeds; capture crisp particles falling and bouncing on the surface. Camera: tight side macro with shallow depth. Motion: slow-motion fall with sharp foreground separation. No text. No faces.',
        transition_to_next: hardCutTransition(),
      },
      {
        shot_id: 'reward_glide_scoop_hold',
        target_duration_seconds: 3.0,
        intent: 'Reward: macro glide then quick spoon/fork scoop showing soft vs crunch contrast',
        camera: 'stabilized macro glide close to surface',
        motion: 'sideways sweep into brief scoop and hero hold',
        model_prompt: 'Shot 3/3, 3s. Reveal: macro glide across the finished topping layer, then a quick spoon/fork scoop showing soft vs crunch contrast. Camera: stabilized close glide. Motion: sideways sweep -> brief scoop -> hero hold. No text. No faces.',
        transition_to_next: null,
      },
    ],
  },
};

function sanitizeText(value, fallback = '') {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function toSentence(value, fallback = '') {
  return sanitizeText(value, fallback).replace(/[. ]+$/g, '');
}

function normalizeNegativeTerms(values) {
  const seen = new Set();
  const result = [];
  const input = Array.isArray(values) ? values : [];
  for (const value of input) {
    const normalized = sanitizeText(value).toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

function mergeNegativeTerms(...values) {
  return normalizeNegativeTerms(values.flat());
}

function clampPromptLength(value, maxChars = KLING_MULTI_SHOT_PROMPT_MAX_CHARS) {
  const cleaned = sanitizeText(value);
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxChars - 3))}...`;
}

function joinPromptSegments(segments) {
  return (Array.isArray(segments) ? segments : [])
    .map((segment) => sanitizeText(segment))
    .filter(Boolean)
    .join(' ');
}

function buildPromptWithPriority({
  requiredSegments,
  optionalSegments,
  criticalFallbackSegments,
  maxChars,
}) {
  const required = (Array.isArray(requiredSegments) ? requiredSegments : [])
    .map((segment) => sanitizeText(segment))
    .filter(Boolean);
  const optional = (Array.isArray(optionalSegments) ? optionalSegments : [])
    .map((segment) => sanitizeText(segment))
    .filter(Boolean);

  const droppedOptional = [...optional];
  let prompt = joinPromptSegments([...required, ...droppedOptional]);

  while (prompt.length > maxChars && droppedOptional.length > 0) {
    droppedOptional.shift();
    prompt = joinPromptSegments([...required, ...droppedOptional]);
  }

  if (prompt.length <= maxChars) return prompt;

  const fallback = joinPromptSegments(criticalFallbackSegments);
  if (fallback.length > 0 && fallback.length <= maxChars) {
    return fallback;
  }
  if (fallback.length > maxChars) {
    return `${fallback.slice(0, Math.max(0, maxChars - 3))}...`;
  }

  return `${prompt.slice(0, Math.max(0, maxChars - 3))}...`;
}

function normalizeShotSignature(shot) {
  return [
    sanitizeText(shot?.intent).toLowerCase(),
    sanitizeText(shot?.camera).toLowerCase(),
    sanitizeText(shot?.motion).toLowerCase(),
  ].join('|');
}

function assertStoryboardShotsAreDistinct(shots = []) {
  const signatures = new Set();
  for (const shot of shots) {
    const signature = normalizeShotSignature(shot);
    if (!signature || signature === '||') {
      throw new Error('Storyboard shot is missing distinctive direction');
    }
    if (signatures.has(signature)) {
      throw new Error('Storyboard shots must be distinct across intent, camera, and motion');
    }
    signatures.add(signature);
  }
}

function buildKlingMultiShotMainPrompt({
  payload,
  retryLevel,
  negativeTerms,
  maxChars = MAIN_PROMPT_MAX_CHARS,
}) {
  const template = payload?.template || {};
  const format = payload?.format_constraints || {};
  const shots = Array.isArray(payload?.storyboard?.shots) ? payload.storyboard.shots : [];
  const clipDuration = Number(format.clip_duration_seconds || 3);
  const totalDuration = Number(format.duration_seconds || 9);
  const aspectRatio = sanitizeText(format.aspect_ratio, '9:16');
  const shotCount = Math.max(1, shots.length);
  const formatLock = `Format lock: ${shotCount} shots x ${clipDuration}s = ${totalDuration}s total at ${aspectRatio}.`;

  const requiredSegments = [
    sanitizeText(template.main_prompt),
    formatLock,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
  ];

  const optionalSegments = [
    `Template: ${toSentence(template.name || template.id || 'Food Cinematic')}.`,
    `Psychology objective: ${sanitizeText(payload?.psychology_objective, PSYCHOLOGY_OBJECTIVE)}.`,
    `Evidence priority: ${(payload?.evidence_priority || []).join(', ')}.`,
    `Risk watchouts: ${(template.risk_flags || payload?.risk_flags || []).join(', ')}.`,
    retryLevel > 0
      ? 'Retry focus: aggressively suppress text-like artifacts and lettering-shaped forms.'
      : '',
    negativeTerms.length > 0 ? `Negative terms: ${negativeTerms.join(', ')}.` : '',
  ];

  const criticalFallbackSegments = [
    `Create one coherent cinematic food reel in ${aspectRatio}.`,
    formatLock,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
  ];

  return buildPromptWithPriority({
    requiredSegments,
    optionalSegments,
    criticalFallbackSegments,
    maxChars,
  });
}

function buildKlingShotPrompt({
  payload,
  shot,
  shotIndex,
  shotCount,
  retryLevel,
  maxChars = KLING_MULTI_SHOT_PROMPT_MAX_CHARS,
}) {
  const format = payload?.format_constraints || {};
  const seconds = Math.max(1, Math.min(12, Math.round(Number(shot?.target_duration_seconds || 3))));
  const shotIdentityRule = `Shot ${shotIndex}/${shotCount}, ${seconds}s.`;
  const actionRule = `Action: ${toSentence(shot?.intent, 'food action')}.`;
  const cameraRule = `Camera: ${toSentence(shot?.camera, 'cinematic close-up')}.`;
  const motionRule = `Motion: ${toSentence(shot?.motion, 'smooth cinematic motion')}.`;

  const requiredSegments = [
    sanitizeText(shot?.model_prompt),
    shotIdentityRule,
    actionRule,
    cameraRule,
    motionRule,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
  ];

  const optionalSegments = [
    `Maintain ${sanitizeText(format.aspect_ratio, '9:16')} filmic realism with stable motion and clean composition.`,
    retryLevel > 0 ? 'Retry focus: strictly suppress any text-like glyphs or symbols.' : '',
  ];

  const criticalFallbackSegments = [
    shotIdentityRule,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
    actionRule,
    cameraRule,
    motionRule,
  ];

  return buildPromptWithPriority({
    requiredSegments,
    optionalSegments,
    criticalFallbackSegments,
    maxChars,
  });
}

function buildAtlasStoryboardBeatText(shot, shotIndex) {
  const seconds = Math.max(1, Math.min(15, Math.round(Number(shot?.target_duration_seconds || 3))));
  return [
    `Beat ${shotIndex}, ${seconds}s.`,
    `Action: ${toSentence(shot?.intent, 'food action')}.`,
    `Camera: ${toSentence(shot?.camera, 'cinematic close-up')}.`,
    `Motion: ${toSentence(shot?.motion, 'smooth cinematic motion')}.`,
  ].join(' ');
}

export function buildAtlasSedeoTaskInput({
  runtimePayload,
  retryIndex = 0,
  promptMaxChars = parsePositiveInt(
    process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS,
    DEFAULT_ATLAS_PROMPT_MAX_CHARS
  ),
}) {
  const safeRetryIndex = Math.max(0, Number.parseInt(String(retryIndex || 0), 10));
  const template = runtimePayload?.template || {};
  const format = runtimePayload?.format_constraints || {};
  const shots = Array.isArray(runtimePayload?.storyboard?.shots)
    ? runtimePayload.storyboard.shots
    : [];

  if (shots.length === 0) {
    throw new Error('Storyboard shots are required for Atlas Sedeo generation');
  }

  assertStoryboardShotsAreDistinct(shots);

  const totalDurationSeconds = Math.round(getStoryboardDurationSeconds(shots) || Number(format.duration_seconds) || 9);
  const aspectRatio = sanitizeText(format.aspect_ratio, '9:16');
  const negativeTerms = normalizeNegativeTerms(runtimePayload?.negative_prompt || []);
  const beatSequence = shots.map((shot, idx) => buildAtlasStoryboardBeatText(shot, idx + 1)).join(' ');

  const requiredSegments = [
    sanitizeText(template.main_prompt),
    `Create one coherent ${totalDurationSeconds}s ${aspectRatio} restaurant food video from the provided first-frame image.`,
    `Continuity lock: same dish, ingredients, kitchen, plating, lighting, and color across all beats.`,
    `Storyboard: ${beatSequence}`,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
  ];

  const optionalSegments = [
    `Template: ${toSentence(template.name || template.id || 'Food Cinematic')}.`,
    `Psychology objective: ${sanitizeText(runtimePayload?.psychology_objective, PSYCHOLOGY_OBJECTIVE)}.`,
    `Evidence priority: ${(runtimePayload?.evidence_priority || []).join(', ')}.`,
    `Risk watchouts: ${(template.risk_flags || runtimePayload?.risk_flags || []).join(', ')}.`,
    safeRetryIndex > 0
      ? 'Retry focus: aggressively suppress any text-like glyphs, labels, packaging lettering, signage, or UI artifacts.'
      : '',
    negativeTerms.length > 0 ? `Avoid: ${negativeTerms.join(', ')}.` : '',
  ];

  const criticalFallbackSegments = [
    `Create one ${totalDurationSeconds}s ${aspectRatio} food video from the first frame image.`,
    NO_TEXT_RULE_SHORT,
    NO_FACE_RULE_SHORT,
    safeRetryIndex > 0
      ? 'Retry focus: aggressively suppress any text-like glyphs, labels, packaging lettering, signage, or UI artifacts.'
      : '',
    'Continuity lock: same dish and same scene throughout.',
    `Storyboard: ${shots.map((shot, idx) => `Beat ${idx + 1}: ${toSentence(shot?.intent, 'food action')}.`).join(' ')}`,
  ];

  return {
    prompt: buildPromptWithPriority({
      requiredSegments,
      optionalSegments,
      criticalFallbackSegments,
      maxChars: promptMaxChars,
    }),
    durationSeconds: Math.max(4, Math.min(15, totalDurationSeconds)),
    aspectRatio,
    resolution: '720p',
    generateAudio: true,
    watermark: false,
  };
}

export function buildSeedanceSingleTaskInput(options) {
  return buildAtlasSedeoTaskInput(options);
}

function buildProviderPromptText({ payload, negativeTerms }) {
  const shot = payload?.shot || {};
  const template = payload?.template || {};
  const format = payload?.format_constraints || {};
  const shotIndex = Number(payload?.shot_index || 1);
  const shotCount = Number(payload?.shot_count || 1);
  const clipSeconds = Number(format.clip_duration_seconds || format.duration_seconds || 5);
  const aspectRatio = sanitizeText(format.aspect_ratio, '9:16');
  const retryLevel = Number(payload?.anti_text_enforcement?.retry_level || 0);

  const sections = [
    `Task: food-only cinematic restaurant reel from one image; ultra-realistic visuals.`,
    `Template: ${toSentence(template.name || template.id || 'Food Cinematic')}.`,
    `Shot: ${shotIndex}/${shotCount} - ${toSentence(shot.intent, 'cinematic food action')}.`,
    `Camera: ${toSentence(shot.camera, 'tight macro framing')}.`,
    `Motion: ${toSentence(shot.motion, 'smooth premium motion')}.`,
    `Format: ${aspectRatio}, ${clipSeconds}s clip, no music, no speech, no subtitles.`,
    'Hard rules: no readable text, letters, numbers, logos, watermarks, captions, UI text, or brand marks.',
    'Hard rules: no human faces, eyes, or full heads; hands/forearms only when interacting with food.',
    'Style: premium food textures, stable composition, natural lighting, family-safe.',
  ];

  if (retryLevel > 0) {
    sections.push('Retry focus: aggressively suppress any text-like glyphs or lettering artifacts.');
  }

  if (negativeTerms.length > 0) {
    sections.push(`Negative terms: ${negativeTerms.join(', ')}.`);
  }

  return sections.join('\n');
}

function normalizeTemplateId(templateId) {
  const id = sanitizeText(templateId, DEFAULT_STUDIO_TEMPLATE_ID);
  return TEMPLATE_LIBRARY[id] ? id : DEFAULT_STUDIO_TEMPLATE_ID;
}

export function listStudioTemplateSummaries() {
  return Object.values(TEMPLATE_LIBRARY).map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    hero_action: template.hero_action,
    risk_flags: template.risk_flags || [],
    storyboard: {
      total_duration_seconds: BASE_CONSTRAINTS.duration_seconds,
      shots: template.shots,
    },
  }));
}

export function getStudioTemplate(templateId) {
  const normalizedId = normalizeTemplateId(templateId);
  return TEMPLATE_LIBRARY[normalizedId];
}

function parsePromptJson(value) {
  const raw = sanitizeText(value);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractTemplateIdFromPrompt(promptText) {
  const parsed = parsePromptJson(promptText);
  if (!parsed) return DEFAULT_STUDIO_TEMPLATE_ID;

  const templateId = sanitizeText(parsed.template_id);
  if (templateId && TEMPLATE_LIBRARY[templateId]) {
    return templateId;
  }

  const fallbackTemplate = sanitizeText(parsed?.template?.id);
  if (fallbackTemplate && TEMPLATE_LIBRARY[fallbackTemplate]) {
    return fallbackTemplate;
  }

  return DEFAULT_STUDIO_TEMPLATE_ID;
}

export function buildStoredPromptEnvelope(templateId) {
  const template = getStudioTemplate(templateId);
  return JSON.stringify({
    schema: 'settro.studio.template.v1',
    template_id: template.id,
    template_name: template.name,
    creative_brief: template.description,
    constraints: BASE_CONSTRAINTS,
  });
}

export function buildRuntimePromptPayload({
  templateId,
  restaurantName,
  projectId,
}) {
  const template = getStudioTemplate(templateId);
  assertStoryboardShotsAreDistinct(template.shots);
  const negativePrompt = mergeNegativeTerms(BASE_NEGATIVE_TERMS, template.template_negative_terms || []);

  return {
    schema: PROMPT_SCHEMA_VERSION,
    prompt_recipe_version: PROMPT_RECIPE_VERSION,
    psychology_objective: PSYCHOLOGY_OBJECTIVE,
    evidence_priority: EVIDENCE_PRIORITY,
    project_id: sanitizeText(projectId),
    provider_target: 'seedance_single_task',
    objective:
      'Generate a hyper-realistic restaurant social reel from a single input image with premium cinematic motion.',
    brand_context: {
      restaurant_name: sanitizeText(restaurantName, 'restaurant'),
    },
    format_constraints: BASE_CONSTRAINTS,
    template: {
      id: template.id,
      name: template.name,
      creative_intent: template.description,
      hero_action: template.hero_action,
      camera_language: template.camera,
      lighting_direction: template.lighting,
      main_prompt: template.main_prompt,
      risk_flags: template.risk_flags || [],
    },
    storyboard: {
      pacing_model: 'hook_action_payoff',
      narrative_flow: ['hook', 'process', 'reward'],
      shots: template.shots.map((shot) => ({
        ...shot,
        textlessness_priority: 'strict',
      })),
    },
    quality_bar: {
      realism: 'high',
      texture_detail: 'high',
      motion_stability: 'high',
      avoid_cartoon_or_cgi_look: true,
    },
    hard_safety_rules: [
      'Do not show human faces, eyes, or full heads.',
      'Hands and forearms may appear while handling food.',
      'No readable letters, words, numbers, logos, brand marks, subtitles, UI text, or watermark.',
      'If text-like shapes appear, render them abstract, blurred, and unreadable.',
      'No explicit, violent, or sensitive imagery.',
      'Keep content family-safe and food-centric.',
    ],
    risk_flags: template.risk_flags || [],
    negative_prompt: negativePrompt,
  };
}

export function getStoryboardDurationSeconds(storyboardShots = []) {
  return storyboardShots.reduce((sum, shot) => (
    sum + Number(shot?.target_duration_seconds || 0)
  ), 0);
}

export function buildShotPromptPayload({ runtimePayload, shotIndex, retryIndex = 0 }) {
  const safeRetryIndex = Math.max(0, Number.parseInt(String(retryIndex || 0), 10));
  const storyboard = Array.isArray(runtimePayload?.storyboard?.shots)
    ? runtimePayload.storyboard.shots
    : [];
  const index = Math.max(0, Math.min(storyboard.length - 1, Number.parseInt(String(shotIndex || 0), 10)));
  const shot = storyboard[index];
  if (!shot) {
    throw new Error('Storyboard shot not found for prompt payload');
  }

  const negativePrompt = [...(runtimePayload.negative_prompt || [])];
  if (safeRetryIndex > 0) {
    negativePrompt.push(
      'readable word',
      'visible character',
      'title card',
      'lower third',
      'brand lettering',
      'packaging text',
      'menu text'
    );
  }

  return {
    ...runtimePayload,
    clip_mode: 'single_shot_for_stitch',
    generation_attempt: safeRetryIndex + 1,
    shot_index: index + 1,
    shot_count: storyboard.length,
    shot,
    negative_prompt: negativePrompt,
    anti_text_enforcement: {
      strict_no_text: true,
      retry_level: safeRetryIndex,
      policy: safeRetryIndex > 0 ? 'strengthened_negative_prompt' : 'baseline',
    },
  };
}

export function buildKlingMultiShotTaskInput({
  runtimePayload,
  retryIndex = 0,
  mainPromptMaxChars = MAIN_PROMPT_MAX_CHARS,
  shotPromptMaxChars = KLING_MULTI_SHOT_PROMPT_MAX_CHARS,
}) {
  const safeRetryIndex = Math.max(0, Number.parseInt(String(retryIndex || 0), 10));
  const shots = Array.isArray(runtimePayload?.storyboard?.shots)
    ? runtimePayload.storyboard.shots
    : [];
  if (shots.length === 0) {
    throw new Error('Storyboard shots are required for Kling native multi-shot generation');
  }

  assertStoryboardShotsAreDistinct(shots);

  const negativeTerms = normalizeNegativeTerms(runtimePayload?.negative_prompt || []);
  const multiPrompt = shots.map((shot, idx) => {
    const duration = Math.max(1, Math.min(12, Math.round(Number(shot?.target_duration_seconds || 3))));
    return {
      prompt: buildKlingShotPrompt({
        payload: runtimePayload,
        shot,
        shotIndex: idx + 1,
        shotCount: shots.length,
        retryLevel: safeRetryIndex,
        maxChars: shotPromptMaxChars,
      }),
      duration,
    };
  });

  const totalDurationSeconds = multiPrompt.reduce((sum, shot) => sum + shot.duration, 0);
  return {
    prompt: buildKlingMultiShotMainPrompt({
      payload: runtimePayload,
      retryLevel: safeRetryIndex,
      negativeTerms,
      maxChars: mainPromptMaxChars,
    }),
    multiPrompt,
    totalDurationSeconds,
  };
}

export function renderProviderPromptFromPayload(payload) {
  const maxChars = parsePositiveInt(process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS, DEFAULT_PROVIDER_PROMPT_MAX_CHARS);
  const negatives = normalizeNegativeTerms(payload?.negative_prompt);

  let truncatedNegatives = [...negatives];
  let prompt = buildProviderPromptText({
    payload,
    negativeTerms: truncatedNegatives,
  });

  while (prompt.length > maxChars && truncatedNegatives.length > 0) {
    truncatedNegatives.pop();
    prompt = buildProviderPromptText({
      payload,
      negativeTerms: truncatedNegatives,
    });
  }

  if (prompt.length > maxChars) {
    return `${prompt.slice(0, Math.max(0, maxChars - 3))}...`;
  }

  return prompt;
}

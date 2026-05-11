export interface StudioTemplateOption {
  id: string;
  name: string;
  description: string;
  heroAction: string;
  shots: Array<{
    id: string;
    intent: string;
    durationSeconds: number;
    transitionToNext: "hard_cut" | "dissolve_80ms" | "dissolve_100ms" | null;
  }>;
}

export const DEFAULT_STUDIO_TEMPLATE_ID = "chef_hands_prep";

export const STUDIO_TEMPLATE_OPTIONS: StudioTemplateOption[] = [
  {
    id: "chef_hands_prep",
    name: "Chef Hands Prep",
    description: "Shows hands slicing or preparing food, then the finished plate. Great for sandwiches, sushi rolls, burritos, or anything that looks amazing when cut open.",
    heroAction: "Cut open the food, show it being made, then show the finished plate.",
    shots: [
      { id: "hook_ready_to_eat_cut", intent: "Close-up of food being sliced open with steam rising", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "process_hands_prep", intent: "Hands assembling or preparing the dish", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "reward_pan_to_plate_hold", intent: "Camera moves to the finished plate on display", durationSeconds: 3, transitionToNext: null },
    ],
  },
  {
    id: "steam_sizzle_closeup",
    name: "Steam and Sizzle",
    description: "Focuses on the heat, sizzle, and steam of cooking. Best for grilled meats, stir-fry, fajitas, or anything cooked on a hot surface.",
    heroAction: "Seasoning hits the pan, steam rises, then the cooked food is revealed.",
    shots: [
      { id: "hook_macro_seasoning_melt", intent: "Close-up of seasoning melting on hot food", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "process_heat_hit_steam_bloom", intent: "Food sizzling on the grill or pan with steam", durationSeconds: 3, transitionToNext: "dissolve_80ms" },
      { id: "reward_baste_slice_reveal", intent: "The hot, finished dish shown up close", durationSeconds: 3, transitionToNext: null },
    ],
  },
  {
    id: "wok_toss_motion",
    name: "Wok Toss Motion",
    description: "Fast, exciting action of food being tossed in a wok or pan. Perfect for Asian cuisine, stir-fry, fried rice, or noodle dishes.",
    heroAction: "Hot wok heats up, food flies through the air, then lands on a plate ready to eat.",
    shots: [
      { id: "hook_hot_wok_tension", intent: "A hot wok or pan heating up, ready to cook", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "process_suspended_toss_arc", intent: "Food being tossed in the air from the pan", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "reward_land_plate_bite_lift", intent: "Food plated and a bite lifted with chopsticks or fork", durationSeconds: 3, transitionToNext: null },
    ],
  },
  {
    id: "sauce_drizzle_finish",
    name: "Sauce Drizzle Finish",
    description: "A beautiful plate gets topped with a slow sauce pour and final garnish. Ideal for pasta, desserts, pancakes, or any dish with a signature sauce.",
    heroAction: "Show the plate, drizzle sauce over it, then add a garnish and reveal the final look.",
    shots: [
      { id: "hook_ready_plate_geometry", intent: "A beautifully arranged plate before the sauce", durationSeconds: 3, transitionToNext: "dissolve_100ms" },
      { id: "process_viscous_ribbon_pour", intent: "Thick sauce being slowly poured over the dish", durationSeconds: 3, transitionToNext: "dissolve_100ms" },
      { id: "reward_garnish_cut_hero_hold", intent: "Final garnish added, then a close-up of the finished dish", durationSeconds: 3, transitionToNext: null },
    ],
  },
  {
    id: "cheese_pull_stack",
    name: "Cheese Pull Stack",
    description: "All about melty, stretchy cheese being pulled apart. Made for burgers, pizza, quesadillas, grilled cheese, or anything with gooey cheese.",
    heroAction: "Open up the food to show melted cheese, pull it apart, then show the final dish.",
    shots: [
      { id: "hook_stack_open_steam", intent: "Food opened to reveal melted cheese inside", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "process_long_cheese_pull", intent: "Cheese being stretched in a long, satisfying pull", durationSeconds: 3, transitionToNext: "dissolve_80ms" },
      { id: "reward_wrap_setdown_hold", intent: "The finished dish set down for a hero shot", durationSeconds: 3, transitionToNext: null },
    ],
  },
  {
    id: "crumble_sprinkle_drop",
    name: "Crumble and Sprinkle",
    description: "Toppings fall and scatter over the dish in a satisfying way. Works well for acai bowls, ice cream, salads, tacos, or anything with crunchy toppings.",
    heroAction: "Show the base dish, sprinkle toppings over it, then scoop into it to show layers.",
    shots: [
      { id: "hook_ready_base_gloss", intent: "The base dish looking glossy and ready for toppings", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "process_texture_rain", intent: "Crumbles, nuts, or sprinkles falling onto the dish", durationSeconds: 3, transitionToNext: "hard_cut" },
      { id: "reward_glide_scoop_hold", intent: "A spoon or fork scoops in to show all the layers", durationSeconds: 3, transitionToNext: null },
    ],
  },
];

const TEMPLATE_ID_SET = new Set(STUDIO_TEMPLATE_OPTIONS.map((template) => template.id));

function normalizeText(value: unknown): string {
  return String(value || "").trim();
}

function parseStoredPromptEnvelope(promptText: unknown): Record<string, unknown> | null {
  const raw = normalizeText(promptText);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function normalizeStudioTemplateId(templateId: unknown): string {
  const id = normalizeText(templateId);
  if (!id || !TEMPLATE_ID_SET.has(id)) {
    return DEFAULT_STUDIO_TEMPLATE_ID;
  }
  return id;
}

export function getStudioTemplate(templateId: unknown): StudioTemplateOption {
  const normalized = normalizeStudioTemplateId(templateId);
  return (
    STUDIO_TEMPLATE_OPTIONS.find((template) => template.id === normalized) ||
    STUDIO_TEMPLATE_OPTIONS[0]
  );
}

export function getStudioTemplateDurationSeconds(templateId: unknown): number {
  const template = getStudioTemplate(templateId);
  return template.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
}

export function buildStoredPromptEnvelope(templateId: unknown): string {
  const template = getStudioTemplate(templateId);
  return JSON.stringify({
    schema: "settro.studio.template.v1",
    template_id: template.id,
    template_name: template.name,
    creative_brief: template.description,
    constraints: {
      aspect_ratio: "9:16",
      duration_seconds: 9,
      audio: "none",
      visible_faces: "forbidden",
      human_visibility: "hands_or_forearms_only",
    },
  });
}

export function extractStoredPromptProjectTitle(promptText: unknown): string {
  const parsed = parseStoredPromptEnvelope(promptText);
  return normalizeText(parsed?.project_title);
}

export function updateStoredPromptEnvelopeProjectTitle(
  promptText: unknown,
  title: unknown
): string {
  const parsed = parseStoredPromptEnvelope(promptText);
  if (!parsed) {
    throw new Error("Stored Studio prompt envelope is invalid");
  }

  return JSON.stringify({
    ...parsed,
    project_title: normalizeText(title),
  });
}

export function extractStudioTemplateId(promptText: unknown): string {
  const parsed = parseStoredPromptEnvelope(promptText);
  if (!parsed) {
    return DEFAULT_STUDIO_TEMPLATE_ID;
  }
  const nestedTemplate =
    parsed.template && typeof parsed.template === "object"
      ? (parsed.template as Record<string, unknown>)
      : null;
  const templateId = normalizeText(parsed.template_id || nestedTemplate?.id);
  return normalizeStudioTemplateId(templateId);
}

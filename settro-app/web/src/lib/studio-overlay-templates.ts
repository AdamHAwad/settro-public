export const STUDIO_OVERLAY_TEMPLATE_IDS = Object.freeze({
  PROFESSIONAL_BANNER: "logo_item_name_promo_cta",
  SIGNATURE_DOCK: "logo_cta_signature_dock",
});

export type StudioOverlayTemplateId =
  (typeof STUDIO_OVERLAY_TEMPLATE_IDS)[keyof typeof STUDIO_OVERLAY_TEMPLATE_IDS];

export type StudioBannerColorPreset =
  | "lime_fresh"
  | "tomato_red"
  | "citrus_orange"
  | "teal_ocean"
  | "royal_blue"
  | "charcoal_slate"
  | "espresso_brown"
  | "cream_sand";

export interface StudioOverlayTemplateConfig {
  headline_text: string;
  supporting_text: string;
  banner_color_preset: StudioBannerColorPreset;
  logo_scale: number;
  text_scale: number;
}

interface OverlayTemplateOption {
  id: StudioOverlayTemplateId;
  name: string;
  description: string;
}

export interface StudioBannerColorOption {
  id: StudioBannerColorPreset;
  label: string;
  gradientCss: string;
  startHex: string;
  endHex: string;
  textColor: "#111827" | "#FFFFFF";
}

const LEGACY_OVERLAY_TEMPLATE_IDS = new Set([
  "logo_only",
  "logo_item_name",
  "logo_promo_cta",
  "logo_item_name_promo_cta",
]);

const KNOWN_STUDIO_OVERLAY_TEMPLATE_IDS = new Set<StudioOverlayTemplateId>([
  STUDIO_OVERLAY_TEMPLATE_IDS.PROFESSIONAL_BANNER,
  STUDIO_OVERLAY_TEMPLATE_IDS.SIGNATURE_DOCK,
]);

export const STUDIO_OVERLAY_TEMPLATE_OPTIONS: OverlayTemplateOption[] = [
  {
    id: STUDIO_OVERLAY_TEMPLATE_IDS.PROFESSIONAL_BANNER,
    name: "Professional Banner",
    description: "Full-width lower banner with logo, headline, and optional supporting line.",
  },
  {
    id: STUDIO_OVERLAY_TEMPLATE_IDS.SIGNATURE_DOCK,
    name: "Signature Dock",
    description: "Premium floating dock with brand logo, bold CTA headline, and optional action chip.",
  },
];

export const STUDIO_BANNER_COLOR_OPTIONS: StudioBannerColorOption[] = [
  {
    id: "lime_fresh",
    label: "Lime Fresh",
    gradientCss: "linear-gradient(118deg, #A1D63B 0%, #86BD28 62%, #6C9F1F 100%)",
    startHex: "#A1D63B",
    endHex: "#6C9F1F",
    textColor: "#111827",
  },
  {
    id: "tomato_red",
    label: "Tomato Red",
    gradientCss: "linear-gradient(118deg, #D84A3F 0%, #BE342B 60%, #9F221E 100%)",
    startHex: "#D84A3F",
    endHex: "#9F221E",
    textColor: "#FFFFFF",
  },
  {
    id: "citrus_orange",
    label: "Citrus Orange",
    gradientCss: "linear-gradient(118deg, #F69A4A 0%, #EF7E2F 60%, #D9671F 100%)",
    startHex: "#F69A4A",
    endHex: "#D9671F",
    textColor: "#111827",
  },
  {
    id: "teal_ocean",
    label: "Teal Ocean",
    gradientCss: "linear-gradient(118deg, #1CA8A2 0%, #0F8B87 60%, #0A6E6C 100%)",
    startHex: "#1CA8A2",
    endHex: "#0A6E6C",
    textColor: "#FFFFFF",
  },
  {
    id: "royal_blue",
    label: "Royal Blue",
    gradientCss: "linear-gradient(118deg, #3D6FDE 0%, #2757C9 58%, #1A3FA5 100%)",
    startHex: "#3D6FDE",
    endHex: "#1A3FA5",
    textColor: "#FFFFFF",
  },
  {
    id: "charcoal_slate",
    label: "Charcoal Slate",
    gradientCss: "linear-gradient(118deg, #475363 0%, #36404E 58%, #252D39 100%)",
    startHex: "#475363",
    endHex: "#252D39",
    textColor: "#FFFFFF",
  },
  {
    id: "espresso_brown",
    label: "Espresso Brown",
    gradientCss: "linear-gradient(118deg, #7A5442 0%, #624334 56%, #4B3227 100%)",
    startHex: "#7A5442",
    endHex: "#4B3227",
    textColor: "#FFFFFF",
  },
  {
    id: "cream_sand",
    label: "Cream Sand",
    gradientCss: "linear-gradient(118deg, #F2E7D4 0%, #E8D6BC 58%, #D5C0A2 100%)",
    startHex: "#F2E7D4",
    endHex: "#D5C0A2",
    textColor: "#111827",
  },
];

const BANNER_COLOR_PRESET_IDS = new Set<StudioBannerColorPreset>(
  STUDIO_BANNER_COLOR_OPTIONS.map((option) => option.id)
);

export const STUDIO_OVERLAY_TEXT_LIMITS = Object.freeze({
  headline_text: 48,
  supporting_text: 42,
});

export const DEFAULT_STUDIO_OVERLAY_TEMPLATE_ID: StudioOverlayTemplateId =
  STUDIO_OVERLAY_TEMPLATE_IDS.PROFESSIONAL_BANNER;

export const DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG: StudioOverlayTemplateConfig = Object.freeze({
  headline_text: "DM us to order",
  supporting_text: "",
  banner_color_preset: "lime_fresh",
  logo_scale: 1.6,
  text_scale: 0.35,
});

export const STUDIO_LOGO_SCALE_LIMITS = Object.freeze({
  min: 0.7,
  max: 3,
});

export const STUDIO_TEXT_SCALE_LIMITS = Object.freeze({
  min: 0.18,
  max: 0.64,
});

function normalizeText(value: unknown, maxLength: number): string {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function clampLogoScale(value: unknown): number {
  const parsed = Number.parseFloat(String(value ?? ""));
  if (!Number.isFinite(parsed)) {
    return DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG.logo_scale;
  }
  return Math.min(STUDIO_LOGO_SCALE_LIMITS.max, Math.max(STUDIO_LOGO_SCALE_LIMITS.min, Number(parsed.toFixed(2))));
}

function clampTextScale(value: unknown): number {
  const parsed = Number.parseFloat(String(value ?? ""));
  if (!Number.isFinite(parsed)) {
    return DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG.text_scale;
  }
  return Math.min(STUDIO_TEXT_SCALE_LIMITS.max, Math.max(STUDIO_TEXT_SCALE_LIMITS.min, Number(parsed.toFixed(2))));
}

function pickFirstNormalizedText(candidates: unknown[], maxLength: number): string {
  for (const candidate of candidates) {
    const normalized = normalizeText(candidate, maxLength);
    if (normalized) {
      return normalized;
    }
  }
  return "";
}

function normalizeColorPreset(value: unknown): StudioBannerColorPreset {
  const normalized = String(value || "").trim().toLowerCase() as StudioBannerColorPreset;
  if (!BANNER_COLOR_PRESET_IDS.has(normalized)) {
    return DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG.banner_color_preset;
  }
  return normalized;
}

function asSourceObject(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") {
    return {};
  }
  return input as Record<string, unknown>;
}

export function normalizeStudioOverlayTemplateId(value: unknown): StudioOverlayTemplateId {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return DEFAULT_STUDIO_OVERLAY_TEMPLATE_ID;

  if (KNOWN_STUDIO_OVERLAY_TEMPLATE_IDS.has(normalized as StudioOverlayTemplateId)) {
    return normalized as StudioOverlayTemplateId;
  }

  if (LEGACY_OVERLAY_TEMPLATE_IDS.has(normalized)) {
    return DEFAULT_STUDIO_OVERLAY_TEMPLATE_ID;
  }

  return DEFAULT_STUDIO_OVERLAY_TEMPLATE_ID;
}

export function getStudioOverlayTemplateOption(
  templateId: StudioOverlayTemplateId
): OverlayTemplateOption {
  return (
    STUDIO_OVERLAY_TEMPLATE_OPTIONS.find((option) => option.id === templateId) ||
    STUDIO_OVERLAY_TEMPLATE_OPTIONS[0]
  );
}

export function deriveLegacyOverlayTemplateConfig(input: {
  caption?: unknown;
  overlayText?: unknown;
}, options: { includeDefaultHeadline?: boolean } = {}): StudioOverlayTemplateConfig {
  const overlayText = normalizeText(input.overlayText, STUDIO_OVERLAY_TEXT_LIMITS.headline_text);
  const caption = normalizeText(input.caption, STUDIO_OVERLAY_TEXT_LIMITS.supporting_text);

  const includeDefaultHeadline = options.includeDefaultHeadline !== false;
  const headlineText =
    overlayText ||
    caption ||
    (includeDefaultHeadline ? DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG.headline_text : "");
  const supportingText =
    overlayText && caption && overlayText.toLowerCase() !== caption.toLowerCase() ? caption : "";

  return {
    ...DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG,
    headline_text: headlineText,
    supporting_text: supportingText,
  };
}

export function normalizeStudioOverlayTemplateConfig(
  templateIdInput: unknown,
  input: unknown,
  fallbackInput?: Partial<StudioOverlayTemplateConfig> | null,
  options: { enforceRequired?: boolean } = {}
): { config: StudioOverlayTemplateConfig; errors: string[] } {
  const templateId = normalizeStudioOverlayTemplateId(templateIdInput);
  const enforceRequired = options.enforceRequired !== false;
  const source = asSourceObject(input);
  const fallback =
    fallbackInput && typeof fallbackInput === "object"
      ? (fallbackInput as Record<string, unknown>)
      : {};

  const headlineText = pickFirstNormalizedText(
    [
      source.headline_text,
      source.item_name,
      source.cta_text,
      source.overlay_text,
      source.caption,
      fallback.headline_text,
      fallback.item_name,
      fallback.cta_text,
      fallback.overlay_text,
      fallback.caption,
      enforceRequired ? "" : DEFAULT_STUDIO_OVERLAY_TEMPLATE_CONFIG.headline_text,
    ],
    STUDIO_OVERLAY_TEXT_LIMITS.headline_text
  );

  const explicitSupportingText = pickFirstNormalizedText(
    [source.supporting_text, fallback.supporting_text],
    STUDIO_OVERLAY_TEXT_LIMITS.supporting_text
  );

  const legacySupportingText = pickFirstNormalizedText(
    [source.cta_text, fallback.cta_text],
    STUDIO_OVERLAY_TEXT_LIMITS.supporting_text
  );

  const supportingText = explicitSupportingText
    ? explicitSupportingText
    : legacySupportingText && legacySupportingText.toLowerCase() !== headlineText.toLowerCase()
      ? legacySupportingText
      : "";

  const bannerColorPreset = normalizeColorPreset(
    source.banner_color_preset ?? fallback.banner_color_preset
  );

  const logoScale = clampLogoScale(source.logo_scale ?? fallback.logo_scale);
  const textScale = clampTextScale(source.text_scale ?? fallback.text_scale);

  const config: StudioOverlayTemplateConfig = {
    headline_text: headlineText,
    supporting_text: supportingText,
    banner_color_preset: bannerColorPreset,
    logo_scale: logoScale,
    text_scale: textScale,
  };

  const errors: string[] = [];

  if (templateId && enforceRequired && !config.headline_text) {
    errors.push("Overlay headline is required.");
  }

  return { config, errors };
}

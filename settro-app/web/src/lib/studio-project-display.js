function normalizeText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractStoredPromptProjectTitle(promptText) {
  const raw = normalizeText(promptText);
  if (!raw) return "";

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return "";
    }
    return normalizeText(parsed.project_title);
  } catch {
    return "";
  }
}

function splitWords(value) {
  return normalizeText(value)
    .split(" ")
    .map((word) => word.trim())
    .filter(Boolean);
}

function toTitleCase(value) {
  return splitWords(value)
    .map((word) => {
      const lower = word.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function trimLeadArticles(value) {
  return normalizeText(value).replace(/^(a|an|the)\s+/i, "");
}

function sanitizeLabel(value, maxWords = 5) {
  const cleaned = trimLeadArticles(
    normalizeText(value)
      .replace(/\b(?:close[\s-]?up|macro)\s+of\b/gi, "")
      .replace(/\b(?:video|reel|ad|commercial|content|clip|shot|moment)\b/gi, "")
      .replace(/[|•]+/g, " ")
      .replace(/[^\w\s'-]/g, " ")
  );

  const words = splitWords(cleaned).slice(0, maxWords);
  return toTitleCase(words.join(" "));
}

function deriveCaptionLead(caption) {
  const normalized = normalizeText(caption);
  if (!normalized) return "";

  const withoutTail = normalized
    .split(/[.!?]/)[0]
    .replace(/\bat\s+[^.?!]+$/i, "")
    .replace(/\b(?:built|designed|made|crafted|optimized|engineered)\s+to\b.*$/i, "")
    .replace(/\bi want it to\b.*$/i, "")
    .trim();

  return sanitizeLabel(withoutTail, 5);
}

function deriveDishLabel(project) {
  const imageAnalysis = project?.creative_package?.image_analysis || null;
  const fromDishType = sanitizeLabel(imageAnalysis?.dish_type, 4);
  if (fromDishType) return fromDishType;

  const fromSubject = sanitizeLabel(imageAnalysis?.subject_name, 4);
  if (fromSubject) return fromSubject;

  return deriveCaptionLead(project?.caption);
}

const ACCENT_PATTERNS = [
  [/cheese stretch/i, "Cheese Stretch"],
  [/\bcarv(?:e|ing)\b/i, "Carve"],
  [/\bhero\b/i, "Hero"],
  [/\bclose[\s-]?up\b|\bmacro\b/i, "Close-Up"],
  [/\bcrunch(?:y)?\b|\bcrispy\b/i, "Crunch"],
  [/\bsizzle\b/i, "Sizzle"],
  [/\bdrizzle\b|\bpour\b/i, "Pour"],
  [/\bgrill(?:ed|ing)?\b|\bflame\b|\brotisserie\b|\bspit\b/i, "Grill"],
  [/\bslice\b/i, "Slice"],
  [/\bsear\b/i, "Sear"],
  [/\btoss\b/i, "Toss"],
];

function deriveAccentLabel(project) {
  const creativePackage = project?.creative_package || null;
  const sources = [
    creativePackage?.concept_summary,
    creativePackage?.shot_plan?.[0]?.intent,
    creativePackage?.shot_plan?.[0]?.camera,
    creativePackage?.shot_plan?.[0]?.motion,
  ]
    .map((value) => normalizeText(value))
    .filter(Boolean);

  const haystack = sources.join(" ");
  if (!haystack) return "";

  for (const [pattern, label] of ACCENT_PATTERNS) {
    if (pattern.test(haystack)) {
      return label;
    }
  }

  return "";
}

export function buildStudioProjectTitle(project) {
  const titleOverride = normalizeText(
    extractStoredPromptProjectTitle(project?.prompt)
  );
  if (titleOverride) {
    return titleOverride;
  }

  const dishLabel = deriveDishLabel(project);
  const accentLabel = deriveAccentLabel(project);

  if (dishLabel && accentLabel) {
    const combined = `${dishLabel} ${accentLabel}`.trim();
    if (
      combined.length <= 40 &&
      !dishLabel.toLowerCase().includes(accentLabel.toLowerCase())
    ) {
      return combined;
    }
  }

  if (dishLabel) {
    return dishLabel.length <= 40 ? dishLabel : sanitizeLabel(dishLabel, 4);
  }

  if (project?.input_image_url) {
    return "Draft Reel";
  }

  return "New Reel";
}

export function buildStudioProjectSubtitle(project) {
  const status = normalizeText(project?.status);
  if (!status) return "";
  return toTitleCase(status);
}

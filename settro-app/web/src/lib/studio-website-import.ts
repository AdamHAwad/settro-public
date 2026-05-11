import { getActivationState } from "@/lib/onboarding-flow";
import type { StudioWebsiteCandidate } from "@/lib/studio-types";

function toObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeCandidateUrl(value: unknown): string {
  return String(value || "").trim();
}

export function buildStudioWebsiteCandidates(
  scrapedBrandData: Record<string, unknown> | null | undefined
): StudioWebsiteCandidate[] {
  const activation = getActivationState(scrapedBrandData || null);

  const candidates = [
    ...activation.food_image_candidates.map((value: unknown) => ({
      url: normalizeCandidateUrl(value),
      kind: "food" as const,
      label: "Food" as const,
    })),
    ...activation.fallback_image_candidates.map((value: unknown) => ({
      url: normalizeCandidateUrl(value),
      kind: "fallback" as const,
      label: "Fallback" as const,
    })),
  ].filter((candidate) => candidate.url.length > 0);

  return candidates.filter(
    (candidate, index, all) =>
      all.findIndex(
        (entry) => entry.url === candidate.url && entry.kind === candidate.kind
      ) === index
  );
}

export function getStudioWebsiteScanSummary(
  scrapedBrandData: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  const activation = getActivationState(scrapedBrandData || null);
  const summary = toObject(activation.image_scan_summary);
  return summary && Object.keys(summary).length > 0 ? summary : null;
}

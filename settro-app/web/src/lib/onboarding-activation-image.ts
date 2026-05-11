import { randomUUID } from "crypto";
import { getAppBaseUrl } from "@/lib/runtime-urls";

export const ONBOARDING_ACTIVATION_IMAGE_BUCKET = "studio-inputs";
export const MAX_ONBOARDING_ACTIVATION_UPLOAD_BYTES = 25 * 1024 * 1024;

const ONBOARDING_ACTIVATION_SEGMENT = "onboarding-activation";
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ONBOARDING_ACTIVATION_PATH_REGEX =
  /^[^/]+\/onboarding-activation\/[0-9a-f-]+\.jpg$/i;

export function isAllowedOnboardingActivationImageMimeType(value: unknown): boolean {
  return ALLOWED_MIME_TYPES.has(String(value || "").trim().toLowerCase());
}

export function buildOnboardingActivationImagePath(restaurantId: string): string {
  return `${restaurantId}/${ONBOARDING_ACTIVATION_SEGMENT}/${randomUUID()}.jpg`;
}

export function isOnboardingActivationImagePath(path: string): boolean {
  return ONBOARDING_ACTIVATION_PATH_REGEX.test(String(path || "").trim());
}

export function buildOnboardingActivationImageUrl(path: string): string {
  const encodedPath = String(path || "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${getAppBaseUrl()}/api/mobile/onboarding/activation/image/${encodedPath}`;
}

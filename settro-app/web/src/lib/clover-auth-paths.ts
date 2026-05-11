import { normalizeCloverLaunchPath } from "@/lib/auth/workos-state-cookie";
import { appendCloverReviewTrace } from "@/lib/clover-review-logging";

type CloverAuthMode = "signin" | "signup";

export function buildCloverAuthGateUrl(
  cloverLaunchPath: string,
  cloverTrace?: string | null
) {
  const params = new URLSearchParams({
    cloverLaunchPath: normalizeCloverLaunchPath(cloverLaunchPath),
  });

  return appendCloverReviewTrace(`/clover/auth?${params.toString()}`, cloverTrace);
}

export function buildCloverAuthStartUrl(
  mode: CloverAuthMode,
  cloverLaunchPath: string,
  cloverTrace?: string | null
) {
  const params = new URLSearchParams({
    mode,
    cloverLaunchPath: normalizeCloverLaunchPath(cloverLaunchPath),
  });

  return appendCloverReviewTrace(`/auth/start?${params.toString()}`, cloverTrace);
}

export function buildCloverBootstrapUrl(
  cloverLaunchPath: string,
  cloverTrace?: string | null
) {
  const params = new URLSearchParams({
    cloverLaunchPath: normalizeCloverLaunchPath(cloverLaunchPath),
  });

  return appendCloverReviewTrace(`/auth/bootstrap?${params.toString()}`, cloverTrace);
}

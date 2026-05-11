import {
  appendMobileAuthCallbackParams,
  normalizeMobileAuthCallbackTarget,
} from "./auth/mobile-callback-target.mjs";

export function buildMobileBillingReturnUrl(callbackTarget, billingStatus) {
  const normalizedCallbackTarget = normalizeMobileAuthCallbackTarget(callbackTarget);
  const normalizedBillingStatus =
    billingStatus === "success" ? "success" : "canceled";

  if (!normalizedCallbackTarget) {
    return null;
  }

  return appendMobileAuthCallbackParams(normalizedCallbackTarget, {
    billing: normalizedBillingStatus,
  });
}

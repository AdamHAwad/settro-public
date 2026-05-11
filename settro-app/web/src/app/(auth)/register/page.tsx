import { withAuth } from "@workos-inc/authkit-nextjs";
import { redirect } from "next/navigation";
import { RegisterSetupForm } from "./RegisterSetupForm";
import {
  normalizeCloverLaunchPath,
  peekPendingCloverLaunchCookie,
} from "@/lib/auth/workos-state-cookie";
import { extractAttributionFields } from "@/lib/acquisition/shared.js";
import { buildCloverBootstrapUrl } from "@/lib/clover-auth-paths";
import { getCloverReviewTraceIdFromSearchParams } from "@/lib/clover-review-logging";
import { peekCloverReviewTraceCookie } from "@/lib/clover-review-trace";

function getReferralCode(searchParams: Record<string, string | string[] | undefined>) {
  return typeof searchParams.ref === "string"
    ? searchParams.ref.trim().toUpperCase()
    : "";
}

function getCloverLaunchPath(
  searchParams: Record<string, string | string[] | undefined>
) {
  const raw = searchParams.cloverLaunchPath;
  if (typeof raw === "string" && raw.trim()) {
    return normalizeCloverLaunchPath(raw);
  }

  return null;
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const auth = await withAuth();
  const resolvedSearchParams = await searchParams;
  const referralCode = getReferralCode(resolvedSearchParams);
  const cloverTraceId =
    getCloverReviewTraceIdFromSearchParams(resolvedSearchParams) ||
    (await peekCloverReviewTraceCookie());
  const cloverLaunchPath =
    getCloverLaunchPath(resolvedSearchParams) ||
    (await peekPendingCloverLaunchCookie());
  const acquisitionAttribution = extractAttributionFields(resolvedSearchParams);

  if (auth.user && cloverLaunchPath) {
    redirect(buildCloverBootstrapUrl(cloverLaunchPath, cloverTraceId));
  }

  if (!auth.user) {
    const params = new URLSearchParams();
    params.set("mode", "signup");

    if (cloverLaunchPath) {
      params.set("cloverLaunchPath", cloverLaunchPath);
    }

    if (cloverTraceId) {
      params.set("cloverTrace", cloverTraceId);
    }

    if (referralCode) {
      params.set("referralCode", referralCode);
    }

    Object.entries(acquisitionAttribution).forEach(([key, value]) => {
      params.set(key, value);
    });

    redirect(`/auth/start?${params.toString()}`);
  }

  return (
    <RegisterSetupForm
      email={auth.user.email}
      initialReferralCode={referralCode}
      initialCloverLaunchPath={cloverLaunchPath}
    />
  );
}

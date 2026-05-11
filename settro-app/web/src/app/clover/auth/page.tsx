import Link from "next/link";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { redirect } from "next/navigation";
import { normalizeCloverLaunchPath } from "@/lib/auth/workos-state-cookie";
import {
  buildCloverAuthStartUrl,
  buildCloverBootstrapUrl,
} from "@/lib/clover-auth-paths";
import {
  appendCloverReviewTrace,
  getCloverReviewTraceIdFromSearchParams,
  logCloverReviewEvent,
} from "@/lib/clover-review-logging";
import { getOrCreateCloverReviewTraceId } from "@/lib/clover-review-trace";

function getCloverLaunchPath(
  searchParams: Record<string, string | string[] | undefined>
) {
  const rawValue = searchParams.cloverLaunchPath;
  const cloverLaunchPath = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  return normalizeCloverLaunchPath(cloverLaunchPath);
}

export default async function CloverAuthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const cloverLaunchPath = getCloverLaunchPath(resolvedSearchParams);
  const traceId = await getOrCreateCloverReviewTraceId({
    traceId: getCloverReviewTraceIdFromSearchParams(resolvedSearchParams),
  });
  const auth = await withAuth();

  logCloverReviewEvent("auth_gate_entry", {
    traceId,
    cloverLaunchPath,
    hasUser: Boolean(auth.user),
    hasExternalId: Boolean(auth.user?.externalId),
  });

  if (auth.user?.externalId) {
    const redirectTo = appendCloverReviewTrace(cloverLaunchPath, traceId);
    logCloverReviewEvent("auth_gate_redirect_launch", {
      traceId,
      cloverLaunchPath,
      redirectTo,
    });
    redirect(redirectTo);
  }

  if (auth.user && !auth.user.externalId) {
    logCloverReviewEvent("auth_gate_redirect_bootstrap", {
      traceId,
      cloverLaunchPath,
    });
    redirect(buildCloverBootstrapUrl(cloverLaunchPath, traceId));
  }

  return (
    <div className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="rounded-3xl border border-border bg-surface p-8 shadow-sm">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-primary">
            Clover Launch
          </p>
          <h1 className="text-3xl font-display font-bold text-text-primary">
            Continue to Settro
          </h1>
          <p className="mt-4 text-base leading-7 text-text-secondary">
            New Clover installs need a Settro account before the marketplace
            connection can finish. Create a new account if this is your first
            time, or sign in to an existing Settro account.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={buildCloverAuthStartUrl("signup", cloverLaunchPath, traceId)}
              className="btn btn-primary"
            >
              Create account
            </Link>
            <Link
              href={buildCloverAuthStartUrl("signin", cloverLaunchPath, traceId)}
              className="btn btn-secondary"
            >
              Sign in
            </Link>
          </div>

          <p className="mt-5 text-sm text-text-muted">
            Both options keep the Clover launch in progress so Settro can finish
            the merchant connection right after authentication.
          </p>
        </div>
      </div>
    </div>
  );
}

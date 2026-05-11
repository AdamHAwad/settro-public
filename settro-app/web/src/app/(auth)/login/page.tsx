import Link from "next/link";
import { redirect } from "next/navigation";

function getBannerState(searchParams: Record<string, string | string[] | undefined>) {
  const error = typeof searchParams.error === "string" ? searchParams.error : null;
  const notice = typeof searchParams.notice === "string" ? searchParams.notice : null;

  if (error === "invalid_or_expired_link") {
    return {
      bannerError: "This link is invalid or expired. Please request a new one.",
      bannerNotice: null,
    };
  }

  if (error === "auth_callback_error") {
    return {
      bannerError: "We could not complete sign-in. Please try again.",
      bannerNotice: null,
    };
  }

  if (notice === "password_updated") {
    return {
      bannerError: null,
      bannerNotice: "Password updated. Please sign in with your new password.",
    };
  }

  return {
    bannerError: null,
    bannerNotice: null,
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { bannerError, bannerNotice } = getBannerState(params);

  if (!bannerError && !bannerNotice) {
    redirect("/auth/start?mode=signin");
  }

  return (
    <div className="card glass w-full max-w-md">
      <h1 className="text-2xl font-display font-bold text-text-primary mb-2">Welcome back</h1>
      <p className="text-text-secondary mb-6">
        Sign in with WorkOS AuthKit. Password, Google, and magic code are all handled in the hosted flow.
      </p>

      {bannerNotice && (
        <div className="bg-success/10 border border-success/20 rounded-xl p-3 mb-4">
          <p className="text-sm text-success">{bannerNotice}</p>
        </div>
      )}

      {bannerError && (
        <div className="bg-error/10 border border-error/20 rounded-xl p-3 mb-4">
          <p className="text-sm text-error">{bannerError}</p>
        </div>
      )}

      <a href="/auth/start?mode=signin" className="btn btn-accent w-full">
        Continue to sign in
      </a>

      <div className="mt-4 text-sm text-text-secondary space-y-2">
        <p>Use the hosted screen to choose Google, password, or a one-time email code.</p>
        <p>
          Need a password reset?{" "}
          <Link href="/forgot-password" className="text-primary hover:underline">
            Start here
          </Link>
        </p>
      </div>
    </div>
  );
}

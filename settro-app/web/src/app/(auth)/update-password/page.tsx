"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createLegacyClient } from "@/lib/supabase/legacy-client";
import * as Sentry from "@sentry/nextjs";

function getUpdatePasswordErrorMessage(message?: string, code?: string): string {
  const normalized = `${code || ""} ${message || ""}`.toLowerCase();

  if (
    normalized.includes("same_password") ||
    normalized.includes("new password should be different") ||
    (normalized.includes("different") && normalized.includes("password"))
  ) {
    return "Use a different password than one you've used before.";
  }

  if (
    normalized.includes("password should be at least") ||
    normalized.includes("weak_password") ||
    normalized.includes("password is too weak")
  ) {
    return "Password is too weak. Use at least 8 characters with stronger variation.";
  }

  return "Unable to update password. Please request a new reset link.";
}

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const verifyRecoverySession = async () => {
      const supabase = createLegacyClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user) {
        router.replace("/login?error=invalid_or_expired_link");
        return;
      }

      setCheckingSession(false);
    };

    verifyRecoverySession();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    const supabase = createLegacyClient();

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        Sentry.captureException(updateError, {
          extra: {
            flow: "update_password",
            errorCode: updateError.code,
            errorMessage: updateError.message,
          },
        });
        setError(
          getUpdatePasswordErrorMessage(updateError.message, updateError.code)
        );
        return;
      }

      const { error: signOutError } = await supabase.auth.signOut({
        scope: "global",
      });

      if (signOutError) {
        Sentry.captureException(signOutError, {
          extra: {
            flow: "update_password_signout",
          },
        });
      }

      router.replace("/login?notice=password_updated");
      router.refresh();
    } catch (error) {
      Sentry.captureException(error, {
        extra: {
          flow: "update_password_unexpected_error",
        },
      });
      setError("Unable to update password. Please request a new reset link.");
    } finally {
      setSaving(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="card glass w-full max-w-md text-center">
        <p className="text-text-secondary">Verifying your reset session...</p>
      </div>
    );
  }

  return (
    <div className="card glass w-full max-w-md">
      <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
        Set a new password
      </h1>
      <p className="text-text-secondary mb-6">
        Enter a new password for your Settro account.
      </p>

      {error && (
        <div className="bg-error/10 border border-error/20 rounded-xl p-3 mb-4">
          <p className="text-sm text-error">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="password" className="label">
            New password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
            placeholder="At least 8 characters"
            required
            minLength={8}
          />
        </div>

        <div>
          <label htmlFor="confirmPassword" className="label">
            Confirm new password
          </label>
          <input
            id="confirmPassword"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="input"
            placeholder="Re-enter your new password"
            required
          />
        </div>

        <button type="submit" disabled={saving} className="btn btn-accent w-full">
          {saving ? "Updating..." : "Update password"}
        </button>
      </form>

      <div className="mt-6 text-center">
        <Link href="/login" className="text-primary hover:underline text-sm">
          Back to login
        </Link>
      </div>
    </div>
  );
}

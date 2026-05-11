"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PLAN_PRICES } from "@/lib/utils";

type RegisterSetupFormProps = {
  email: string;
  initialReferralCode: string;
  initialCloverLaunchPath: string | null;
};

export function RegisterSetupForm({
  email,
  initialReferralCode,
  initialCloverLaunchPath,
}: RegisterSetupFormProps) {
  const router = useRouter();
  const [restaurantName, setRestaurantName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [referrerName, setReferrerName] = useState<string | null>(null);

  useEffect(() => {
    const normalizedReferralCode = referralCode.trim().toUpperCase();

    if (!normalizedReferralCode) {
      setReferrerName(null);
      return;
    }

    const controller = new AbortController();

    fetch("/api/referrals/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: normalizedReferralCode }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Referral validation failed");
        }

        return response.json();
      })
      .then((data) => {
        setReferrerName(data.valid ? data.referrerName : null);
      })
      .catch((fetchError) => {
        if ((fetchError as Error).name !== "AbortError") {
          setReferrerName(null);
        }
      });

    return () => {
      controller.abort();
    };
  }, [referralCode]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const normalizedRestaurantName = restaurantName.trim();
    const normalizedReferralCode = referralCode.trim().toUpperCase();

    if (!normalizedRestaurantName) {
      setError("Enter your restaurant name.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantName: normalizedRestaurantName,
          referralCode: normalizedReferralCode || undefined,
          cloverLaunchPath: initialCloverLaunchPath || undefined,
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Failed to complete setup.");
      }

      router.replace(payload.redirectTo || "/subscribe");
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "Failed to complete setup."
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="card glass w-full max-w-md">
      {referrerName && (
        <div className="bg-primary/10 border border-primary/20 rounded-xl p-3 mb-4">
          <p className="text-sm text-text-primary">
            Referred by <strong>{referrerName}</strong>
          </p>
        </div>
      )}

      <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
        Finish setting up your restaurant
      </h1>
      <p className="text-text-secondary mb-6">
        You&apos;re signed in as <strong>{email}</strong>. Add your restaurant details to finish setup and choose a plan starting at ${PLAN_PRICES.minimal}/mo.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="restaurantName" className="label">
            Restaurant name
          </label>
          <input
            id="restaurantName"
            type="text"
            value={restaurantName}
            onChange={(event) => setRestaurantName(event.target.value)}
            className="input"
            placeholder="Joe's Pizza"
            required
          />
        </div>

        <div>
          <label htmlFor="referralCode" className="label">
            Referral code
          </label>
          <input
            id="referralCode"
            type="text"
            value={referralCode}
            onChange={(event) => setReferralCode(event.target.value.toUpperCase())}
            className="input"
            placeholder="Optional"
          />
        </div>

        {error && (
          <div className="bg-error/10 border border-error/20 rounded-xl p-3">
            <p className="text-sm text-error">{error}</p>
          </div>
        )}

        <button type="submit" disabled={submitting} className="btn btn-accent w-full">
          {submitting ? "Finishing setup..." : "Continue to setup"}
        </button>
      </form>
    </div>
  );
}

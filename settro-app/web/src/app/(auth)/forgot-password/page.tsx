"use client";

import Link from "next/link";
import { useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    const params = new URLSearchParams({
      mode: "recovery",
    });

    if (email.trim()) {
      params.set("email", email.trim().toLowerCase());
    }

    window.location.href = `/auth/start?${params.toString()}`;
  };

  return (
    <div className="card glass w-full max-w-md">
      <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
        Reset your password
      </h1>
      <p className="text-text-secondary mb-6">
        We&apos;ll send you into the hosted recovery flow. If you entered an email, it will be prefilled on the next screen.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="input"
            placeholder="you@restaurant.com"
          />
        </div>

        <button type="submit" disabled={submitting} className="btn btn-accent w-full">
          {submitting ? "Redirecting..." : "Continue to recovery"}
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

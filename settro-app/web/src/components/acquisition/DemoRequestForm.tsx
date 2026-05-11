"use client";

import Link from "next/link";
import { useState } from "react";
import { appendAttributionToUrl } from "@/lib/acquisition/shared.js";

type DemoRequestFormProps = {
  initialAttribution: Record<string, string>;
  initialInterestKind: string;
};

type SubmissionState =
  | { status: "idle"; error: null }
  | { status: "submitting"; error: null }
  | { status: "error"; error: string }
  | { status: "success"; error: null };

export function DemoRequestForm({
  initialAttribution,
  initialInterestKind,
}: DemoRequestFormProps) {
  const signupHref = appendAttributionToUrl("/register", initialAttribution);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [submission, setSubmission] = useState<SubmissionState>({
    status: "idle",
    error: null,
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmission({ status: "submitting", error: null });

    try {
      const response = await fetch("/api/acquisition/prospects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          email,
          restaurantName,
          phone,
          message,
          interestKind: initialInterestKind,
          attribution: initialAttribution,
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Failed to submit demo request.");
      }

      setSubmission({ status: "success", error: null });
      setName("");
      setEmail("");
      setRestaurantName("");
      setPhone("");
      setMessage("");
    } catch (error) {
      setSubmission({
        status: "error",
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit demo request.",
      });
    }
  };

  if (submission.status === "success") {
    return (
      <div className="w-full max-w-xl rounded-3xl border border-border/80 bg-card/90 p-8 shadow-2xl">
        <h1 className="text-3xl font-bold text-text-primary mb-3">
          Request received
        </h1>
        <p className="text-text-secondary leading-7 mb-6">
          We have your request and will follow up shortly. If you want to start
          setup now, you can continue directly into signup.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={signupHref} className="btn btn-primary">
            Start signup
          </Link>
          <Link href="/" className="btn btn-outline">
            Back to Settro
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-xl rounded-3xl border border-border/80 bg-card/90 p-8 shadow-2xl">
      <div className="mb-6">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/80 mb-3">
          Demo request
        </div>
        <h1 className="text-3xl font-bold text-text-primary mb-3">
          Talk through your direct-order workflow
        </h1>
        <p className="text-text-secondary leading-7">
          Use this form for MCP follow-up, landing-page sales handoff, and
          calculator ROI follow-up. We will respond with a concrete next step,
          not a generic autoresponder.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="demo-name" className="label">
            Name
          </label>
          <input
            id="demo-name"
            type="text"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="demo-email" className="label">
            Email
          </label>
          <input
            id="demo-email"
            type="email"
            className="input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="demo-restaurant" className="label">
            Restaurant name
          </label>
          <input
            id="demo-restaurant"
            type="text"
            className="input"
            value={restaurantName}
            onChange={(event) => setRestaurantName(event.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="demo-phone" className="label">
            Phone
          </label>
          <input
            id="demo-phone"
            type="tel"
            className="input"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Optional"
          />
        </div>

        <div>
          <label htmlFor="demo-message" className="label">
            Message
          </label>
          <textarea
            id="demo-message"
            className="input min-h-32 resize-y"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Optional"
          />
        </div>

        {submission.status === "error" && submission.error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {submission.error}
          </div>
        ) : null}

        <button
          type="submit"
          className="btn btn-primary w-full"
          disabled={submission.status === "submitting"}
        >
          {submission.status === "submitting"
            ? "Submitting..."
            : "Request demo"}
        </button>
      </form>
    </div>
  );
}

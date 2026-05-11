"use client";

import { useMemo, useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { runWebsiteCrawlJob } from "@/lib/website-crawl-client";

interface ActivationWebsiteStepProps {
  restaurantId: string;
  data: {
    existing_website_url?: string;
    scraped_brand_data?: Record<string, unknown> | null;
    brand_logo_status?: "missing" | "processing" | "ready" | "failed";
    brand_logo_path?: string;
    brand_logo_source_url?: string;
    brand_logo_error?: string;
  };
  onUpdate: (updates: Partial<ActivationWebsiteStepProps["data"]>) => void;
  onNext: () => void;
}

function isValidWebsiteUrl(value: string): boolean {
  try {
    const normalized =
      value.startsWith("http://") || value.startsWith("https://")
        ? value
        : `https://${value}`;
    const parsed = new URL(normalized);
    return Boolean(parsed.hostname && parsed.hostname.includes("."));
  } catch {
    return false;
  }
}

function normalizeWebsiteUrl(value: string): string {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export default function ActivationWebsiteStep({
  restaurantId,
  data,
  onUpdate,
  onNext,
}: ActivationWebsiteStepProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const websiteUrl = String(data.existing_website_url || "").trim();
  const websiteValid = useMemo(
    () => !websiteUrl || isValidWebsiteUrl(websiteUrl),
    [websiteUrl]
  );
  const logoStatus = String(data.brand_logo_status || "missing").trim().toLowerCase();
  const activationPhotoCount = useMemo(() => {
    const activation =
      data.scraped_brand_data &&
      typeof data.scraped_brand_data === "object" &&
      !Array.isArray(data.scraped_brand_data)
        ? (data.scraped_brand_data.activation as { food_image_candidates?: unknown[] } | undefined)
        : undefined;
    return Array.isArray(activation?.food_image_candidates)
      ? activation.food_image_candidates.length
      : 0;
  }, [data.scraped_brand_data]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!websiteUrl) {
      setError("Website URL is required.");
      return;
    }

    if (!websiteValid) {
      setError("Please enter a valid website URL.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setWarning(null);

    try {
      const payload = await runWebsiteCrawlJob({
        restaurantId,
        websiteUrl: normalizeWebsiteUrl(websiteUrl),
        purpose: "activation_assets",
        minimumFoodCandidateCount: 6,
      });

      const normalizedStatus = String(payload?.status || "").trim().toLowerCase();
      if (["failed", "cancelled", "timed_out"].includes(normalizedStatus)) {
        throw new Error(
          String(payload?.errorMessage || "Website crawl did not succeed.")
        );
      }

      const currentBrandData =
        data.scraped_brand_data &&
        typeof data.scraped_brand_data === "object" &&
        !Array.isArray(data.scraped_brand_data)
          ? data.scraped_brand_data
          : null;
      const nextBrandData =
        payload?.brandData &&
        typeof payload.brandData === "object" &&
        !Array.isArray(payload.brandData)
          ? (payload.brandData as Record<string, unknown>)
          : currentBrandData;
      const nextLogoStatus = String(
        payload?.brand_logo_status || data.brand_logo_status || "processing"
      ) as "processing" | "failed" | "ready" | "missing";

      onUpdate({
        existing_website_url: String(
          payload?.website_url || normalizeWebsiteUrl(websiteUrl)
        ),
        scraped_brand_data: nextBrandData,
        brand_logo_status: nextLogoStatus,
        brand_logo_path: String(payload?.brand_logo_path || data.brand_logo_path || ""),
        brand_logo_source_url: String(
          payload?.brand_logo_source_url || data.brand_logo_source_url || ""
        ),
        brand_logo_error: String(payload?.brand_logo_error || data.brand_logo_error || ""),
      });

      const warnings = Array.isArray(payload?.warnings)
        ? payload.warnings.filter((entry: unknown) => typeof entry === "string" && entry.trim().length > 0)
        : [];
      if (warnings.length > 0) {
        setWarning(warnings[0] as string);
      }

      onNext();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Failed to scan website.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
          <Globe className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">Start With Your Website</h2>
          <p className="text-sm text-text-muted">
            Add one URL and Settro will pull your brand, logo, and food photos in the background.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-light/60 p-4">
        <label htmlFor="activation-website-url" className="block text-sm font-medium text-text-secondary">
          Website URL
        </label>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            id="activation-website-url"
            type="url"
            value={data.existing_website_url || ""}
            onChange={(event) => {
              onUpdate({ existing_website_url: event.target.value });
              if (error) setError(null);
            }}
            className="input-field flex-1"
            placeholder="https://yourrestaurant.com"
            required
          />
          <button
            type="submit"
            disabled={submitting}
            className="btn btn-accent min-w-[144px]"
          >
            {submitting ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Submitting
              </span>
            ) : (
              "Submit"
            )}
          </button>
        </div>
        <p className="mt-3 text-xs text-text-muted">
          We validate the URL, fetch the live page, and start logo detection immediately.
        </p>
        {!websiteValid && websiteUrl ? (
          <p className="mt-2 text-sm text-error">Please enter a valid website URL.</p>
        ) : null}
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-background/70 p-4 sm:grid-cols-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-text-muted">Website</div>
          <div className="mt-1 text-sm text-text-primary">
            {websiteUrl || "Waiting for URL"}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-text-muted">Logo Scan</div>
          <div className="mt-1 text-sm capitalize text-text-primary">
            {logoStatus}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-text-muted">Activation Photos</div>
          <div className="mt-1 text-sm text-text-primary">
            {activationPhotoCount > 0 ? `${activationPhotoCount} candidates ready` : "Preparing candidates"}
          </div>
        </div>
      </div>

      {warning ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          {warning}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
          {error}
        </div>
      ) : null}
    </form>
  );
}

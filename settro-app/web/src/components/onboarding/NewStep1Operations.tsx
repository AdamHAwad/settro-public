"use client";

import { useMemo, useState } from "react";
import {
  getConnectedPosProvider,
  normalizeUsForwardNumber,
  requiresForwardNumber as planRequiresForwardNumber,
} from "@/lib/onboarding-flow";
import { runWebsiteCrawlJob } from "@/lib/website-crawl-client";
import { getPosProviderLogoClassName, getPosProviderLogoSrc } from "@/lib/pos-provider-logo";
import { getEnabledPosTypes, isSupportedPosProvider, type SupportedPosProvider } from "@/lib/pos-types";
import { CheckCircle2, ExternalLink, Globe } from "lucide-react";
import GooglePlaceIdPicker from "./GooglePlaceIdPicker";
type BrandLogoStatus = "missing" | "processing" | "ready" | "failed";
type ForwardNumberSource = "places_new" | "places_legacy" | "places_client" | null;

interface NewStep1Props {
  data: {
    restaurant_name?: string;
    primary_forward_number?: string;
    ordering_url: string;
    ordering_site_type: string;
    ordering_site_config?: Record<string, unknown> | null;
    google_place_id?: string;
    existing_website_url?: string;
    scraped_brand_data?: Record<string, unknown> | null;
    brand_logo_path?: string;
    brand_logo_source_url?: string;
    brand_logo_status?: BrandLogoStatus;
    brand_logo_error?: string;
  };
  restaurantId: string;
  showRestaurantNameField: boolean;
  subscriptionPlan: string | null;
  onUpdate: (data: Partial<NewStep1Props["data"]>) => void;
  onSaveCritical?: (data: Partial<NewStep1Props["data"]>) => Promise<void> | void;
  onNext: () => void;
  onMenuScrapeTriggered?: () => void;
  onSlugGenerated?: (slug: string) => void;
  heading?: string;
  description?: string;
  continueLabel?: string;
  onBack?: () => void;
  showWebsiteField?: boolean;
  websiteRequired?: boolean;
  skipLogoScanOnContinue?: boolean;
  posReturnTo?: string | null;
}

function isValidWebsiteUrl(value: string): boolean {
  try {
    const maybeUrl = value.startsWith("http://") || value.startsWith("https://")
      ? value
      : `https://${value}`;
    const parsed = new URL(maybeUrl);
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

export default function NewStep1Operations({
  data,
  restaurantId,
  showRestaurantNameField,
  subscriptionPlan,
  onUpdate,
  onSaveCritical,
  onNext,
  heading = "Setup Basics",
  description = "Add your website first, then connect your POS.",
  continueLabel = "Continue",
  showWebsiteField = true,
  websiteRequired = true,
  skipLogoScanOnContinue = false,
  posReturnTo = null,
  onBack,
}: NewStep1Props) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoUiState, setLogoUiState] = useState<"idle" | "scanning" | "found" | "needs_upload" | "failed">("idle");
  const [placeSuggestedForwardNumber, setPlaceSuggestedForwardNumber] = useState<string | null>(null);
  const [placeForwardNumberSource, setPlaceForwardNumberSource] = useState<ForwardNumberSource>(null);
  const [forwardNumberConfirmed, setForwardNumberConfirmed] = useState(
    Boolean(String(data.primary_forward_number || "").trim())
  );

  const connectedPos = getConnectedPosProvider(data);
  const hasGooglePlaceId = Boolean(String(data.google_place_id || "").trim());
  const hasRestaurantName = Boolean(String(data.restaurant_name || "").trim());
  const needsForwardNumber = planRequiresForwardNumber(subscriptionPlan);
  const forwardNumberValue = String(data.primary_forward_number || "").trim();
  const forwardNumberValid = Boolean(normalizeUsForwardNumber(forwardNumberValue));
  const websiteUrl = String(data.existing_website_url || "").trim();
  const hasWebsiteUrl = Boolean(websiteUrl);
  const websiteValid = isValidWebsiteUrl(websiteUrl);
  const persistedLogoStatus = (data.brand_logo_status || "missing") as BrandLogoStatus;
  const logoReady = persistedLogoStatus === "ready" || logoUiState === "found";
  const showForwardNumberConfirmationPrompt =
    needsForwardNumber &&
    Boolean(placeSuggestedForwardNumber) &&
    !forwardNumberConfirmed;
  const enabledPosOptions = useMemo(
    () => getEnabledPosTypes().filter((pos): pos is { value: SupportedPosProvider; label: string } => isSupportedPosProvider(pos.value)),
    []
  );

  const clearForwardNumberError = () => {
    if (!errors.primary_forward_number) return;
    setErrors((prev) => {
      const next = { ...prev };
      delete next.primary_forward_number;
      return next;
    });
  };

  const clearPosError = () => {
    if (!errors.ordering_site_type) return;
    setErrors((prev) => {
      const next = { ...prev };
      delete next.ordering_site_type;
      return next;
    });
  };

  const persistForwardNumber = async (value: string): Promise<boolean> => {
    const normalized = normalizeUsForwardNumber(value);
    if (!normalized) return false;

    onUpdate({ primary_forward_number: normalized });
    try {
      if (onSaveCritical) {
        await onSaveCritical({ primary_forward_number: normalized });
      }
      return true;
    } catch {
      setErrors((prev) => ({
        ...prev,
        primary_forward_number: "Failed to save forwarding number. Please try again.",
      }));
      return false;
    }
  };

  const handleConfirmSuggestedForwardNumber = async () => {
    const persisted = await persistForwardNumber(forwardNumberValue);
    if (!persisted) return;
    setForwardNumberConfirmed(true);
    clearForwardNumberError();
  };

  const handleScanLogo = async (): Promise<boolean> => {
    if (!websiteValid) {
      setErrors((prev) => ({
        ...prev,
        existing_website_url: "Enter a valid website URL before scanning for logo.",
      }));
      return false;
    }

    setLogoUiState("scanning");
    onUpdate({
      existing_website_url: normalizeWebsiteUrl(websiteUrl),
      brand_logo_status: "processing",
      brand_logo_error: "",
    });

    try {
      const payload = await runWebsiteCrawlJob({
        restaurantId,
        websiteUrl: normalizeWebsiteUrl(websiteUrl),
        purpose: "activation_assets",
      });

      if (payload?.status !== "succeeded") {
        throw new Error(
          String(payload?.errorMessage || "Failed to scan website logo.")
        );
      }

      const brandLogoStatus = String(payload?.brand_logo_status || "failed") as BrandLogoStatus;

      onUpdate({
        existing_website_url: String(payload?.website_url || normalizeWebsiteUrl(websiteUrl)),
        scraped_brand_data: (payload?.brandData || null) as Record<string, unknown> | null,
        brand_logo_status: brandLogoStatus,
        brand_logo_path: String(payload?.brand_logo_path || ""),
        brand_logo_source_url: String(payload?.brand_logo_source_url || ""),
        brand_logo_error: String(payload?.brand_logo_error || ""),
      });

      if (brandLogoStatus === "ready") {
        setLogoUiState("found");
        setErrors((prev) => {
          const next = { ...prev };
          delete next.brand_logo;
          delete next.existing_website_url;
          return next;
        });
        return true;
      }

      setLogoUiState("needs_upload");
      setErrors((prev) => ({
        ...prev,
        brand_logo: "We could not detect a usable logo automatically. Upload one manually.",
      }));
      return false;
    } catch (error) {
      setLogoUiState("failed");
      onUpdate({
        brand_logo_status: "failed",
        brand_logo_error: error instanceof Error ? error.message : "Logo scan failed",
      });
      setErrors((prev) => ({
        ...prev,
        brand_logo: error instanceof Error ? error.message : "Logo scan failed",
      }));
      return false;
    }
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();

    const nextErrors: Record<string, string> = {};
    if (showRestaurantNameField && !hasRestaurantName) {
      nextErrors.restaurant_name = "Please enter your restaurant name before continuing.";
    }
    if (!hasGooglePlaceId) {
      nextErrors.google_place_id = "Please select your restaurant (Google Place ID) before continuing.";
    }
    if (!connectedPos) {
      nextErrors.ordering_site_type = "Connect Square or Clover before continuing.";
    }
    if (needsForwardNumber) {
      if (!forwardNumberValue) {
        nextErrors.primary_forward_number = "Forwarding number is required for Growth/Scale onboarding.";
      } else if (!forwardNumberValid) {
        nextErrors.primary_forward_number =
          "Enter a valid US forwarding number (10 digits or +1 E.164 format).";
      }
    }
    if (websiteRequired && !hasWebsiteUrl) {
      nextErrors.existing_website_url = "Website URL is required.";
    } else if (websiteRequired && !websiteValid) {
      nextErrors.existing_website_url = "Please enter a valid website URL.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (websiteRequired && !skipLogoScanOnContinue && !logoReady) {
      await handleScanLogo();
    }

    if (needsForwardNumber) {
      const persisted = await persistForwardNumber(forwardNumberValue);
      if (!persisted) {
        setErrors((prev) => ({
          ...prev,
          primary_forward_number:
            "Enter a valid US forwarding number (10 digits or +1 E.164 format).",
        }));
        return;
      }
      setForwardNumberConfirmed(true);
    }

    onNext();
  };

  const canContinue =
    hasGooglePlaceId &&
    Boolean(connectedPos) &&
    (!needsForwardNumber || forwardNumberValid) &&
    (!websiteRequired || (hasWebsiteUrl && websiteValid)) &&
    (!showRestaurantNameField || hasRestaurantName);

  return (
    <form onSubmit={handleContinue} className="space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <Globe className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">{heading}</h2>
          <p className="text-sm text-text-muted">{description}</p>
        </div>
      </div>

      {showRestaurantNameField && (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-text-secondary">
            Restaurant Name
          </label>
          <input
            type="text"
            value={data.restaurant_name || ""}
            onChange={(e) => {
              onUpdate({ restaurant_name: e.target.value });
              if (errors.restaurant_name) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.restaurant_name;
                  return next;
                });
              }
            }}
            className="input-field w-full max-w-md"
            placeholder="Your Restaurant Name"
          />
          {errors.restaurant_name && (
            <p className="text-sm text-error">{errors.restaurant_name}</p>
          )}
        </div>
      )}

      {showWebsiteField && (
        <div className="space-y-2">
          <label htmlFor="onboarding-website-url" className="block text-sm font-medium text-text-secondary">
            Website URL {websiteRequired && <span className="text-error">*</span>}
          </label>
          <input
            id="onboarding-website-url"
            type="url"
            value={data.existing_website_url || ""}
            onChange={(event) => {
              onUpdate({ existing_website_url: event.target.value });
              if (errors.existing_website_url) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.existing_website_url;
                  return next;
                });
              }
            }}
            className="input-field w-full"
            placeholder="https://yourrestaurant.com"
            required={websiteRequired}
          />
          <p className="text-xs text-text-muted">We use this to auto-detect and host your logo for Studio overlays.</p>
          {errors.existing_website_url && (
            <p className="text-sm text-error">{errors.existing_website_url}</p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <GooglePlaceIdPicker
          restaurantId={restaurantId}
          initialPlaceId={data.google_place_id || undefined}
          onPlaceIdChange={(placeId) => onUpdate({ google_place_id: placeId })}
          onPlaceIdSaved={(result) => {
            const suggested = normalizeUsForwardNumber(result.suggestedForwardNumber || "");
            if (!suggested) return;

            setPlaceSuggestedForwardNumber(suggested);
            setPlaceForwardNumberSource(result.forwardNumberSource);

            if (!String(data.primary_forward_number || "").trim()) {
              onUpdate({ primary_forward_number: suggested });
              setForwardNumberConfirmed(false);
              clearForwardNumberError();
            }
          }}
        />
        {errors.google_place_id && (
          <p className="text-sm text-error">{errors.google_place_id}</p>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor="onboarding-forward-number" className="block text-sm font-medium text-text-secondary">
          Restaurant Phone Number {needsForwardNumber && <span className="text-error">*</span>}
        </label>
        <div className="relative">
          <input
            id="onboarding-forward-number"
            type="tel"
            value={data.primary_forward_number || ""}
            onChange={(event) => {
              onUpdate({ primary_forward_number: event.target.value });
              setForwardNumberConfirmed(false);
              clearForwardNumberError();
            }}
            onBlur={() => {
              void persistForwardNumber(String(data.primary_forward_number || ""));
            }}
            className={`input-field w-full ${errors.primary_forward_number ? "border-error" : ""}`}
            placeholder="+1 (555) 555-1234"
          />
        </div>
        {showForwardNumberConfirmationPrompt && (
          <div className="rounded-lg border border-border bg-surface-light/70 p-3 text-sm text-text-secondary">
            <p>
              Is this right?
              {placeForwardNumberSource
                ? ` Auto-filled from Google Place (${
                    placeForwardNumberSource === "places_new"
                      ? "new"
                      : placeForwardNumberSource === "places_legacy"
                      ? "legacy"
                    : "browser details"
                  } data).`
                : ""}
            </p>
            <p className="mt-1 text-xs text-text-muted">
              Update the number directly in the field above if it needs to be corrected.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  void handleConfirmSuggestedForwardNumber();
                }}
              >
                Yes
              </button>
            </div>
          </div>
        )}
        {errors.primary_forward_number && (
          <p className="text-sm text-error">{errors.primary_forward_number}</p>
        )}
        {!errors.primary_forward_number && needsForwardNumber && !forwardNumberValid && forwardNumberValue && (
          <p className="text-xs text-amber-200">
            Use a valid US number format: 10 digits or +1 followed by 10 digits.
          </p>
        )}
      </div>

      <div className={`grid grid-cols-1 gap-3 ${enabledPosOptions.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {enabledPosOptions.map((provider) => {
          const providerConnected = connectedPos === provider.value;
          const connectHref = `/api/${provider.value}/connect?restaurant_id=${encodeURIComponent(restaurantId)}${
            posReturnTo
              ? `&return_to=${encodeURIComponent(posReturnTo)}`
              : ""
          }`;

          return (
            <div
              key={provider.value}
              className={`rounded-xl border p-4 text-left transition-colors ${
                providerConnected ? "border-success/30 bg-success/5" : "border-border"
              }`}
            >
              <div className="flex items-center gap-3">
                <img
                  src={getPosProviderLogoSrc(provider.value)}
                  alt={provider.label}
                  className={getPosProviderLogoClassName("h-8 w-8")}
                />
                <div className="flex-1">
                  <div className="font-medium text-text-primary">{provider.label}</div>
                  <div className="text-xs text-text-muted">
                    {`Connect ${provider.label} to import your menu and accept payments.`}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                {providerConnected ? (
                  <button
                    type="button"
                    className="btn btn-secondary inline-flex items-center gap-2"
                    disabled
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Connected
                  </button>
                ) : (
                  <a
                    className={`btn btn-primary inline-flex items-center gap-2 ${!hasGooglePlaceId ? "pointer-events-none opacity-50" : ""}`}
                    href={connectHref}
                    onClick={() => {
                      if (!hasGooglePlaceId) {
                        setErrors((prev) => ({
                          ...prev,
                          google_place_id: `Please select your restaurant (Google Place ID) before connecting ${provider.label}.`,
                        }));
                        return;
                      }

                      clearPosError();
                    }}
                  >
                    Connect <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {errors.ordering_site_type && (
        <p className="text-sm text-error">{errors.ordering_site_type}</p>
      )}

      {onBack ? (
        <div className="flex gap-3">
          <button
            type="button"
            className="btn btn-secondary flex-1"
            onClick={() => onBack?.()}
          >Back</button>
          <button
            type="submit"
            className="btn btn-primary flex-1"
            disabled={!canContinue || logoUiState === "scanning"}
          >
            {continueLabel}
          </button>
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!canContinue || logoUiState === "scanning"}
          >
            {continueLabel}
          </button>
        </div>
      )}
    </form>
  );
}

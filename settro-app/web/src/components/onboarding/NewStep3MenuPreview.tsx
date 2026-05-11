"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { UtensilsCrossed, Loader2, ExternalLink, AlertCircle, Check, Info } from "lucide-react";

interface NewStep3Props {
  restaurantId: string;
  websiteSlug: string;
  orderingUrl: string;
  orderingSiteType: string;
  onNext?: () => void;
  onBack?: () => void;
  heading?: string;
  description?: string;
  continueLabel?: string;
  posStepNumber?: number;
  /**
   * Settings uses this component as a read-only preview without onboarding navigation.
   * Defaults to true to preserve existing onboarding behavior.
   */
  showNavigation?: boolean;
}

type MenuStatus = "pending" | "in_progress" | "completed" | "failed";

interface MenuStatusResponse {
  status: MenuStatus;
  itemCount: number;
  categoryCount: number;
  error?: string | null;
  websiteSlug?: string | null;
}

export default function NewStep3MenuPreview({
  restaurantId,
  websiteSlug,
  orderingUrl,
  orderingSiteType,
  onNext,
  onBack,
  heading = "Your Hosted Menu",
  description,
  continueLabel = "Continue",
  posStepNumber = 1,
  showNavigation = true,
}: NewStep3Props) {
  const [menuStatus, setMenuStatus] = useState<MenuStatus>("pending");
  const [itemCount, setItemCount] = useState(0);
  const [categoryCount, setCategoryCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [fetchedSlug, setFetchedSlug] = useState<string | null>(null);
  const [slugGenerating, setSlugGenerating] = useState(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pollCountRef = useRef(0);
  const slugRequestedRef = useRef(false);

  const posType =
    orderingSiteType === "square"
      ? "square"
      : orderingSiteType === "clover"
        ? "clover"
        : null;
  const isMenuSyncSupported = posType === "square" || posType === "clover";
  const posLabel = posType === "square" ? "Square" : "Clover";

  // Use prop slug or fallback to fetched slug from API (trim/normalize to avoid empty strings).
  const effectiveSlug = (websiteSlug && websiteSlug.trim().length > 0 ? websiteSlug.trim() : null) || fetchedSlug;

  const fetchMenuStatus = useCallback(async () => {
    if (!isMenuSyncSupported) return;

    try {
      const response = await fetch(`/api/menu/status?restaurantId=${restaurantId}`);
      if (!response.ok) throw new Error("Failed to fetch menu status");

      const data: MenuStatusResponse = await response.json();
      setMenuStatus(data.status);
      setItemCount(data.itemCount);
      setCategoryCount(data.categoryCount);

      // Update slug from API if we don't have one from props
      if (data.websiteSlug && (!websiteSlug || websiteSlug.trim().length === 0)) {
        setFetchedSlug(data.websiteSlug);
      }

      if (data.error) {
        setError(data.error);
      }

      // Stop polling if completed or failed, or after max attempts
      if (data.status === "completed" || data.status === "failed") {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
      }
    } catch (err) {
      console.error("Error fetching menu status:", err);
    }
  }, [restaurantId, isMenuSyncSupported, websiteSlug]);

  // Start polling on mount
  useEffect(() => {
    if (!isMenuSyncSupported) {
      setMenuStatus("completed");
      return;
    }

    // Initial fetch
    fetchMenuStatus();

    // Poll every 5 seconds
    pollIntervalRef.current = setInterval(() => {
      pollCountRef.current += 1;

      // Stop after 60 attempts (5 minutes)
      if (pollCountRef.current > 60) {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        return;
      }

      fetchMenuStatus();
    }, 5000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [fetchMenuStatus, isMenuSyncSupported]);

  const menuUrl = effectiveSlug ? `/m/${effectiveSlug}` : null;

  // If a restaurant doesn't yet have a slug, generate it so the hosted menu preview can load.
  // This is idempotent server-side (returns existing slug if already set).
  useEffect(() => {
    if (!isMenuSyncSupported) return;
    if (effectiveSlug) return;
    if (!restaurantId) return;
    if (slugRequestedRef.current) return;

    slugRequestedRef.current = true;
    setSlugGenerating(true);
    setSlugError(null);

    fetch("/api/onboarding/generate-slug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { slug?: string; error?: string } | null;
        if (!res.ok) {
          throw new Error(data?.error || "Failed to generate slug");
        }
        const slug = typeof data?.slug === "string" ? data.slug.trim() : "";
        if (!slug) {
          throw new Error("Slug generation returned empty slug");
        }
        setFetchedSlug(slug);
      })
      .catch((err) => {
        console.error("Failed to generate website slug:", err);
        setSlugError(err instanceof Error ? err.message : "Failed to generate slug");
      })
      .finally(() => {
        setSlugGenerating(false);
      });
  }, [restaurantId, effectiveSlug, isMenuSyncSupported]);

  const renderContent = () => {
    // Unsupported POS - show info message
    if (!isMenuSyncSupported) {
      return (
        <div className="text-center py-8">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Info className="w-8 h-8 text-primary" />
          </div>
          <h3 className="text-lg font-medium text-text-primary mb-2">
            Menu Import Not Available
          </h3>
          <p className="text-text-muted text-sm max-w-md mx-auto">
            {`To import your menu automatically, connect Square or Clover in Step ${posStepNumber}.`}
          </p>
        </div>
      );
    }

    // Loading state
    if (menuStatus === "pending" || menuStatus === "in_progress") {
      return (
        <div className="text-center py-8">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
          </div>
          <h3 className="text-lg font-medium text-text-primary mb-2">
            Importing Your Menu
          </h3>
          <p className="text-text-muted text-sm max-w-md mx-auto">
            We&apos;re pulling your menu from {posLabel}. This usually takes a few minutes.
            Feel free to continue while we work on it.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2 text-sm text-text-muted">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            Scanning menu items...
          </div>
        </div>
      );
    }

    // Failed state
    if (menuStatus === "failed") {
      return (
        <div className="text-center py-8">
          <div className="w-16 h-16 rounded-full bg-error/10 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-error" />
          </div>
          <h3 className="text-lg font-medium text-text-primary mb-2">
            Menu Import Issue
          </h3>
          <p className="text-text-muted text-sm max-w-md mx-auto">
            We couldn&apos;t import your menu automatically. Don&apos;t worry - customers
            will still be able to order through your {posLabel} connection.
          </p>
          {error && (
            <p className="text-xs text-error mt-2">{error}</p>
          )}
          {orderingUrl ? (
            <a
              href={orderingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-primary hover:underline mt-4 text-sm"
            >
              {`View your ${posLabel} ordering page`}
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : null}
        </div>
      );
    }

    // Completed state - show menu iframe
    if (menuStatus === "completed" && menuUrl) {
      return (
        <div className="space-y-4">
          {/* Success message */}
          <div className="flex items-center gap-3 p-4 bg-primary/5 rounded-xl border border-primary/10">
            <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
              <Check className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 className="font-medium text-text-primary">
                Your Menu is Ready!
              </h3>
              <p className="text-sm text-text-muted">
                We found {categoryCount} categories and {itemCount} items.
                This is how customers who haven&apos;t seen your menu will see it.
              </p>
            </div>
          </div>

          {/* Menu Preview */}
          <div className="relative rounded-xl overflow-hidden border border-border bg-surface-light">
            <div className="flex items-center justify-between p-3 border-b border-border">
              <span className="text-sm text-text-muted">Menu Preview</span>
              <a
                href={menuUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary hover:underline flex items-center gap-1"
              >
                Open in new tab
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="relative h-[500px]">
              {!iframeLoaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface">
                  <Loader2 className="w-6 h-6 text-primary animate-spin" />
                </div>
              )}
              <iframe
                src={menuUrl}
                className="w-full h-full"
                onLoad={() => setIframeLoaded(true)}
                title="Menu Preview"
              />
            </div>
          </div>
        </div>
      );
    }

    // No slug yet
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 rounded-full bg-surface-light flex items-center justify-center mx-auto mb-4">
          {slugGenerating ? (
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
          ) : (
            <UtensilsCrossed className="w-8 h-8 text-text-muted" />
          )}
        </div>
        <h3 className="text-lg font-medium text-text-primary mb-2">
          {slugGenerating ? "Preparing Your Hosted Menu" : "Menu Preview Coming Soon"}
        </h3>
        <p className="text-text-muted text-sm max-w-md mx-auto">
          {slugGenerating
            ? "We are generating your hosted menu link so the preview can load."
            : "Your hosted menu page is being prepared. You can continue to the next step."
          }
        </p>
        {slugError ? (
          <p className="text-xs text-error mt-2">{slugError}</p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <UtensilsCrossed className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">{heading}</h2>
          <p className="text-sm text-text-muted">
            {description || (
              isMenuSyncSupported
                ? "Preview how your menu will appear to customers"
                : "Customers will be directed to your ordering page"
            )}
          </p>
        </div>
      </div>

      {renderContent()}

      {showNavigation && (
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => onBack?.()}
            className="btn btn-secondary flex-1"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => onNext?.()}
            className="btn btn-accent flex-1"
          >
            {continueLabel}
          </button>
        </div>
      )}
    </div>
  );
}

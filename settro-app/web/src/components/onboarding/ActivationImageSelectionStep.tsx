"use client";

import { useMemo, useState } from "react";
import { ImagePlus, Loader2, RefreshCw, SkipForward } from "lucide-react";
import { getActivationState, mergeActivationState } from "@/lib/onboarding-flow";

interface ActivationImageSelectionStepProps {
  data: {
    scraped_brand_data?: Record<string, unknown> | null;
  };
  onUpdate: (updates: Partial<ActivationImageSelectionStepProps["data"]>) => void;
  onSaveCritical?: (updates: Partial<ActivationImageSelectionStepProps["data"]>) => Promise<void> | void;
  onBack: () => void;
  onNext: () => void;
  onSkipVideo: () => void;
}

export default function ActivationImageSelectionStep({
  data,
  onUpdate,
  onSaveCritical,
  onBack,
  onNext,
  onSkipVideo,
}: ActivationImageSelectionStepProps) {
  const activation = useMemo(
    () => getActivationState(data.scraped_brand_data),
    [data.scraped_brand_data]
  );
  const [showFallback, setShowFallback] = useState(
    activation.food_image_candidates.length === 0
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  const selectedImageUrl = activation.selected_image_url;

  const visibleCandidates = useMemo(() => {
    const source = (
      showFallback
        ? activation.fallback_image_candidates
        : activation.food_image_candidates
    ).map((candidate: unknown) => String(candidate));
    return source
      .slice(0, 6)
      .filter((candidate: string) => !brokenImages.includes(candidate));
  }, [
    activation.fallback_image_candidates,
    activation.food_image_candidates,
    brokenImages,
    showFallback,
  ]);

  const persistActivation = async (updates: Record<string, unknown>) => {
    const nextBrandData = mergeActivationState(data.scraped_brand_data, updates);
    onUpdate({ scraped_brand_data: nextBrandData });
    if (onSaveCritical) {
      await onSaveCritical({ scraped_brand_data: nextBrandData });
    }
  };

  const handleContinue = async () => {
    if (!selectedImageUrl) {
      setError("Pick one photo to continue.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await persistActivation({
        selected_image_url: selectedImageUrl,
        selection_mode: showFallback ? "fallback_candidate" : "food_candidate",
        activation_studio_project_id: null,
        video_status: null,
        video_skip_reason: null,
        video_preview_acknowledged: false,
        publish_status: null,
        publish_targets: [],
        publish_completed_channels: [],
        publish_failed_channels: [],
        publish_skip_reason: null,
      });
      onNext();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to save your selection.");
    } finally {
      setSaving(false);
    }
  };

  const handleSkipVideo = async () => {
    setSaving(true);
    setError(null);
    try {
      await persistActivation({
        selected_image_url: null,
        selection_mode: "skip_video",
        activation_studio_project_id: null,
        video_status: "skipped",
        video_skip_reason: "image_selection_skipped",
        video_preview_acknowledged: false,
        publish_status: "skipped",
        publish_skip_reason: "video_skipped",
        publish_targets: [],
        publish_completed_channels: [],
        publish_failed_channels: [],
      });
      onSkipVideo();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to skip video.");
    } finally {
      setSaving(false);
    }
  };

  const emptyState = visibleCandidates.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
          <ImagePlus className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">Choose a Food Photo</h2>
          <p className="text-sm text-text-muted">
            Pick the image Settro should use to generate your first 9:16 promo video.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-light/60 px-4 py-3 text-sm text-text-secondary">
        <span>
          {activation.image_scan_summary.food_candidate_count || activation.food_image_candidates.length} food candidates found
        </span>
        <span className="text-text-muted">•</span>
        <span>
          {activation.image_scan_summary.fallback_candidate_count || activation.fallback_image_candidates.length} fallback images ready
        </span>
        <button
          type="button"
          className="ml-auto inline-flex items-center gap-2 text-primary hover:underline"
          onClick={() => setShowFallback((current) => !current)}
        >
          <RefreshCw className="h-4 w-4" />
          {showFallback ? "Show food-only picks" : "Show fallback images"}
        </button>
      </div>

      {emptyState ? (
        <div className="rounded-2xl border border-border bg-background/70 px-5 py-8 text-center">
          <p className="text-base font-medium text-text-primary">
            {showFallback
              ? "We still couldn’t find a usable website photo."
              : "No clear food photos were detected on the website."}
          </p>
          <p className="mt-2 text-sm text-text-muted">
            Retry the website scan, reveal fallback images, or continue setup without a video.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {!showFallback ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowFallback(true)}
              >
                Show fallback images
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              Retry scan
            </button>
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                void handleSkipVideo();
              }}
              disabled={saving}
            >
              Continue without video
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCandidates.map((candidate: string) => {
            const imageUrl = String(candidate);
            const selected = selectedImageUrl === imageUrl;

            return (
              <button
                key={imageUrl}
                type="button"
                onClick={() => {
                  setError(null);
                  void persistActivation({
                    selected_image_url: imageUrl,
                    selection_mode: showFallback ? "fallback_candidate" : "food_candidate",
                  }).catch((persistError) => {
                    setError(
                      persistError instanceof Error
                        ? persistError.message
                        : "Failed to save your selection."
                    );
                  });
                }}
                className={`group overflow-hidden rounded-2xl border text-left transition ${
                  selected
                    ? "border-primary ring-2 ring-primary/40"
                    : "border-border hover:border-primary/40"
                }`}
              >
                <div className="aspect-[4/5] overflow-hidden bg-surface-light">
                  <img
                    src={imageUrl}
                    alt=""
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    onError={() => {
                      setBrokenImages((current) => (current.includes(imageUrl) ? current : [...current, imageUrl]));
                    }}
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm font-medium text-text-primary">
                    {selected ? "Selected" : "Use this photo"}
                  </span>
                  <span className="text-xs uppercase tracking-[0.16em] text-text-muted">
                    {showFallback ? "Fallback" : "Food"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {error ? (
        <div className="rounded-xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
          {error}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <button type="button" onClick={onBack} className="btn btn-secondary">
          Back
        </button>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              void handleSkipVideo();
            }}
            className="btn btn-secondary inline-flex items-center gap-2"
            disabled={saving}
          >
            <SkipForward className="h-4 w-4" />
            Continue without video
          </button>
          <button
            type="button"
            onClick={() => {
              void handleContinue();
            }}
            disabled={saving || !selectedImageUrl}
            className="btn btn-accent min-w-[180px]"
          >
            {saving ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving
              </span>
            ) : (
              "Use this photo"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

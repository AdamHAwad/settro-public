"use client";

import type { ChangeEvent, RefObject } from "react";
import { motion } from "framer-motion";
import { Globe, ImagePlus, Loader2, RefreshCw } from "lucide-react";
import type { StudioProject } from "@/lib/studio-types";
import { sourceBadgeLabel } from "../studio-helpers";

export interface WebsiteCandidate {
  url: string;
  label: string;
  kind: "food" | "fallback";
}

interface SourcePhaseProps {
  activeProject: StudioProject;
  uploading: boolean;
  websiteUrl: string;
  websiteCandidates: WebsiteCandidate[];
  websiteScanning: boolean;
  websiteImporting: boolean;
  websiteError: string | null;
  onRefreshWebsiteImages: () => void;
  onImportCandidate: (candidateUrl: string, target: "primary") => void;
  onUploadImage: (event: ChangeEvent<HTMLInputElement>) => void;
  uploadInputRef: RefObject<HTMLInputElement | null>;
}

const PHASE_ENTER = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.25, 0.1, 0.25, 1] as [number, number, number, number] },
};

export default function SourcePhase({
  activeProject,
  uploading,
  websiteUrl,
  websiteCandidates,
  websiteScanning,
  websiteImporting,
  websiteError,
  onRefreshWebsiteImages,
  onImportCandidate,
  onUploadImage,
  uploadInputRef,
}: SourcePhaseProps) {
  const inputImageReady = Boolean(activeProject.input_image_url);
  let websiteHost: string | null = null;
  if (websiteUrl) {
    try {
      websiteHost = new URL(websiteUrl).hostname.replace(/^www\./, "");
    } catch {
      websiteHost = websiteUrl;
    }
  }

  return (
    <motion.div {...PHASE_ENTER} className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-text-primary">
            Source image
          </h2>
          <p className="mt-1 max-w-lg text-sm leading-relaxed text-text-secondary">
            Start with one strong dish photo. Upload directly or pick one from your website.
          </p>
        </div>
        {inputImageReady && (
          <span className="shrink-0 rounded-md bg-success/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-success">
            {sourceBadgeLabel(activeProject.entry_image_source || null)}
          </span>
        )}
      </div>

      {/* ── Upload + Import ── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upload */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <ImagePlus className="h-4 w-4 text-primary" />
            Upload image
          </div>
          <p className="text-sm text-text-secondary">
            One clean food photo — this is the anchor for the whole reel.
          </p>
          <label className="btn btn-accent inline-flex cursor-pointer">
            {uploading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ImagePlus className="mr-2 h-4 w-4" />
            )}
            {inputImageReady ? "Replace image" : "Upload image"}
            <input
              ref={uploadInputRef as React.RefObject<HTMLInputElement>}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onUploadImage}
              disabled={uploading}
            />
          </label>
        </div>

        {/* Website import */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <Globe className="h-4 w-4 text-primary" />
            Import from website
          </div>
          <p className="text-sm text-text-secondary">
            We pull the strongest food photos from the saved restaurant website automatically.
          </p>
          {websiteHost ? (
            <div className="space-y-3 rounded-2xl border border-border bg-surface/80 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-text-muted">
                    Website on file
                  </p>
                  <p className="mt-1 text-sm font-medium text-text-primary">
                    {websiteHost}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary shrink-0"
                  onClick={onRefreshWebsiteImages}
                  disabled={websiteScanning || websiteImporting}
                >
                  {websiteScanning ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1 h-4 w-4" />
                  )}
                  {websiteScanning ? "Scanning" : "Refresh photos"}
                </button>
              </div>

              {websiteScanning ? (
                <p className="text-sm text-text-secondary">
                  Scanning the saved website and its subpages for food photos.
                </p>
              ) : websiteCandidates.length > 0 ? (
                <p className="text-sm text-text-secondary">
                  {websiteCandidates.length} website photos are ready to import into this project.
                </p>
              ) : (
                <p className="text-sm text-text-secondary">
                  No stored website photos yet. Studio will fetch them automatically from the saved website.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border px-4 py-5 text-sm text-text-secondary">
              No restaurant website is saved yet, so Studio cannot auto-import website photos for this project.
            </div>
          )}

          {websiteError && (
            <p className="text-xs text-error">{websiteError}</p>
          )}
        </div>
      </div>

      {/* ── Website candidates ── */}
      {websiteCandidates.length > 0 && (
        <div className="space-y-3 border-t border-border pt-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-text-primary">
                Website candidates
              </p>
              <p className="mt-0.5 text-xs text-text-muted">
                Pick the photo that should drive the video.
              </p>
            </div>
            {websiteScanning && (
              <RefreshCw className="h-4 w-4 animate-spin text-text-muted" />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {websiteCandidates.map((candidate) => (
              <div key={candidate.url} className="group overflow-hidden rounded-xl">
                <div className="aspect-[4/5] overflow-hidden bg-surface-light">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={candidate.url}
                    alt=""
                    className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-1 pt-2">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-text-muted">
                    {candidate.label}
                  </span>
                  <button
                    type="button"
                    className="text-xs font-medium text-primary transition hover:text-primary/80"
                    disabled={websiteImporting}
                    onClick={() => onImportCandidate(candidate.url, "primary")}
                  >
                    {websiteImporting ? (
                      <Loader2 className="inline h-3 w-3 animate-spin" />
                    ) : (
                      "Use as main"
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

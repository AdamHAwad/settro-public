"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { CheckCircle2, ExternalLink, Loader2, Lock, Send, XCircle } from "lucide-react";
import type { StudioProject } from "@/lib/studio-types";
import type { deriveStudioPreflightState } from "@/lib/studio-ux";
import { publicationLinks } from "../studio-helpers";

interface PublishPhaseProps {
  activeProject: StudioProject;
  caption: string;
  preflight: ReturnType<typeof deriveStudioPreflightState>;
  publishing: boolean;
  saveStateLabel: string | null;
  selectedChannels: Array<"instagram" | "facebook">;
  channelConnections: { instagram: boolean; facebook: boolean };
  onCaptionChange: (value: string) => void;
  onChannelToggle: (channel: "instagram" | "facebook", checked: boolean) => void;
  onPublish: () => void;
}

const PHASE_ENTER = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.25, 0.1, 0.25, 1] as [number, number, number, number] },
};

export default function PublishPhase({
  activeProject,
  caption,
  preflight,
  publishing,
  saveStateLabel,
  selectedChannels,
  channelConnections,
  onCaptionChange,
  onChannelToggle,
  onPublish,
}: PublishPhaseProps) {
  const published = activeProject.status === "published";
  const disabled = publishing || !preflight.canPublish;
  const links = publicationLinks(activeProject.publications);
  const [captionSuggestions, setCaptionSuggestions] = useState<string[]>([]);
  const [captionSuggestionsLoading, setCaptionSuggestionsLoading] = useState(false);
  const [captionSuggestionsError, setCaptionSuggestionsError] = useState<string | null>(null);
  const cachedCaptionSuggestions = useMemo(
    () =>
      Array.isArray(activeProject.creative_package?.caption_suggestions)
        ? activeProject.creative_package.caption_suggestions
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        : [],
    [activeProject.creative_package?.caption_suggestions]
  );

  const suggestionSignature = useMemo(
    () =>
      JSON.stringify({
        id: activeProject.id,
        updated_at: activeProject.updated_at,
        question_answers: activeProject.creative_package?.question_answers || {},
        concept_summary: activeProject.creative_package?.concept_summary || "",
      }),
    [
      activeProject.creative_package?.concept_summary,
      activeProject.creative_package?.question_answers,
      activeProject.id,
      activeProject.updated_at,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();

    setCaptionSuggestions([]);
    setCaptionSuggestionsError(null);

    if (!activeProject.creative_package?.question_answers) {
      return () => {
        cancelled = true;
        abortController.abort();
      };
    }

    if (cachedCaptionSuggestions.length > 0) {
      setCaptionSuggestions(cachedCaptionSuggestions);
      return () => {
        cancelled = true;
        abortController.abort();
      };
    }

    void (async () => {
      setCaptionSuggestionsLoading(true);
      try {
        const response = await fetch(
          `/api/studio/projects/${activeProject.id}/caption-suggestions`,
          {
            cache: "no-store",
            signal: abortController.signal,
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data?.error || "Failed to load caption ideas");
        }
        if (cancelled) return;
        setCaptionSuggestions(
          Array.isArray(data?.suggestions)
            ? data.suggestions.map((value: unknown) => String(value || "").trim()).filter(Boolean)
            : []
        );
      } catch (error) {
        if (abortController.signal.aborted || cancelled) {
          return;
        }
        setCaptionSuggestionsError(
          error instanceof Error ? error.message : "Failed to load caption ideas"
        );
      } finally {
        if (!cancelled) {
          setCaptionSuggestionsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [
    activeProject.id,
    activeProject.creative_package?.question_answers,
    cachedCaptionSuggestions,
    suggestionSignature,
  ]);

  return (
    <motion.div {...PHASE_ENTER} className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-text-primary">
            Publish
          </h2>
          <p className="mt-1 max-w-lg text-sm leading-relaxed text-text-secondary">
            Finalize the caption, confirm channels, and push the reel live.
          </p>
        </div>
        {published && (
          <span className="shrink-0 rounded-md bg-success/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-success">
            Published
          </span>
        )}
      </div>

      {/* ── Caption + Channels ── */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
        {/* Caption */}
        <div className="grid gap-2">
          <label
            htmlFor="publish-caption"
            className="block text-sm font-medium text-text-primary"
          >
            Caption
          </label>
          <textarea
            id="publish-caption"
            value={caption}
            onChange={(event) => onCaptionChange(event.target.value)}
            rows={7}
            className="input-field min-h-[168px] w-full resize-y"
            placeholder="write your own caption or tap a quick idea below."
          />
          {captionSuggestionsLoading && (
            <p className="text-[11px] text-text-muted">loading caption ideas…</p>
          )}
          {captionSuggestionsError && (
            <p className="text-[11px] text-amber-500">{captionSuggestionsError}</p>
          )}
          {captionSuggestions.length > 0 && !captionSuggestionsLoading && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  quick caption ideas
                </p>
                <p className="text-[11px] text-text-muted">
                  tap one to fill the caption
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {captionSuggestions.map((suggestion) => {
                  const active = caption.trim() === suggestion;
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      className={`rounded-full border px-2.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? "border-primary/45 bg-primary/8 text-text-primary"
                          : "border-border bg-surface text-text-secondary hover:border-primary/35 hover:text-text-primary"
                      }`}
                      onClick={() => onCaptionChange(suggestion)}
                      disabled={publishing}
                    >
                      {suggestion}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {saveStateLabel && (
            <p className="text-[11px] text-text-muted">{saveStateLabel}</p>
          )}
        </div>

        {/* Right column: channels + preflight */}
        <div className="space-y-5">
          {/* Channel toggles */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-text-primary">Channels</p>

            {(["instagram", "facebook"] as const).map((channel) => {
              const connected = channelConnections[channel];
              const checked = selectedChannels.includes(channel);
              const channelLabel = channel === "instagram" ? "Instagram Reels" : "Facebook Reels";

              return (
                <label
                  key={channel}
                  className={`
                    flex items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 transition
                    ${!connected ? "opacity-50" : "hover:border-border-light cursor-pointer"}
                  `}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!connected}
                    onChange={(event) => onChannelToggle(channel, event.target.checked)}
                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span className="text-sm text-text-primary">{channelLabel}</span>
                  {!connected && (
                    <span className="ml-auto flex items-center gap-1 text-[10px] text-text-muted">
                      <Lock className="h-3 w-3" />
                      Not connected
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          {/* Preflight checklist */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
              Readiness
            </p>
            {preflight.checks.map((check) => (
              <div key={check.id} className="flex items-center gap-1.5 text-xs">
                {check.pass ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span className={check.pass ? "text-text-primary" : "text-text-secondary"}>
                  {check.label}
                </span>
              </div>
            ))}

            {preflight.needsSettingsLink && (
              <Link
                href="/settings"
                className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline"
              >
                Open Settings to reconnect channels
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* ── Publication links ── */}
      {links.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Published
          </p>
          <div className="flex flex-wrap gap-2">
            {links.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-surface-light px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-primary/10"
              >
                {link.channel === "instagram" ? "Instagram" : "Facebook"}
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* ── Footer action ── */}
      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <p className="text-sm text-text-secondary">
          {published
            ? "Already published. Update the caption and publish again."
            : preflight.primaryBlockReason || "Ready to publish."}
        </p>
        <button
          type="button"
          className="btn btn-accent shrink-0"
          onClick={onPublish}
          disabled={disabled}
        >
          {publishing ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Publishing…
            </>
          ) : (
            <>
              <Send className="mr-2 h-4 w-4" />
              Publish
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}

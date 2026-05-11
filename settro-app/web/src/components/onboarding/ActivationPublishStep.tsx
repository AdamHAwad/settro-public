"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Facebook, Instagram, Loader2, SkipForward } from "lucide-react";
import type { StudioProject, StudioPublication } from "@/lib/studio-types";
import { createOnboardingReturnTo, getActivationState, mergeActivationState } from "@/lib/onboarding-flow";
import { mapStudioErrorCodeToMessage } from "@/lib/studio-ux";

interface ActivationPublishStepProps {
  data: {
    scraped_brand_data?: Record<string, unknown> | null;
  };
  onUpdate: (updates: Partial<ActivationPublishStepProps["data"]>) => void;
  onSaveCritical?: (updates: Partial<ActivationPublishStepProps["data"]>) => Promise<void> | void;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  initialError?: string | null;
}

type Channel = "instagram" | "facebook";

const CHANNELS: Array<{ id: Channel; label: string; Icon: typeof Instagram | typeof Facebook }> = [
  { id: "instagram", label: "Instagram", Icon: Instagram },
  { id: "facebook", label: "Facebook", Icon: Facebook },
];

function normalizeVideoIdentity(videoUrl: string | null): string | null {
  if (!videoUrl) return null;

  try {
    const parsed = new URL(videoUrl, "http://localhost");
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    const noHash = videoUrl.split("#")[0] || videoUrl;
    return noHash.split("?")[0] || videoUrl;
  }
}

function latestPublicationByChannel(
  publications: StudioPublication[] | null | undefined,
  channel: Channel
): StudioPublication | null {
  if (!Array.isArray(publications)) return null;
  return publications.find((publication) => publication.channel === channel) || null;
}

export default function ActivationPublishStep({
  data,
  onUpdate,
  onSaveCritical,
  onBack,
  onNext,
  onSkip,
  initialError = null,
}: ActivationPublishStepProps) {
  const activation = useMemo(
    () => getActivationState(data.scraped_brand_data),
    [data.scraped_brand_data]
  );
  const [project, setProject] = useState<StudioProject | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestIncomingVideoUrlRef = useRef<string | null>(null);
  const renderVideoUrlRef = useRef<string | null>(null);
  const [renderVideoUrl, setRenderVideoUrl] = useState<string | null>(null);

  const selectedTargets = activation.publish_targets as Channel[];
  const projectId = activation.activation_studio_project_id;
  const incomingPreviewVideoUrl = project?.preview_video_url || null;
  const incomingVideoIdentity = useMemo(
    () => normalizeVideoIdentity(incomingPreviewVideoUrl),
    [incomingPreviewVideoUrl]
  );

  const persistActivation = useCallback(
    async (updates: Record<string, unknown>) => {
      const nextBrandData = mergeActivationState(data.scraped_brand_data, updates);
      onUpdate({ scraped_brand_data: nextBrandData });
      if (onSaveCritical) {
        await onSaveCritical({ scraped_brand_data: nextBrandData });
      }
    },
    [data.scraped_brand_data, onSaveCritical, onUpdate]
  );

  const syncPublicationState = useCallback(
    async (nextProject: StudioProject) => {
      const nextSelectedTargets = activation.publish_targets as Channel[];
      if (nextSelectedTargets.length === 0) return;

      const publications = nextSelectedTargets
        .map((channel: Channel) => latestPublicationByChannel(nextProject.publications, channel))
        .filter((publication): publication is StudioPublication => Boolean(publication));

      const completedChannels = publications
        .filter((publication: StudioPublication) => publication.status === "succeeded")
        .map((publication: StudioPublication) => publication.channel);
      const failedChannels = publications
        .filter((publication: StudioPublication) => publication.status === "failed")
        .map((publication: StudioPublication) => publication.channel);
      const terminalCount = completedChannels.length + failedChannels.length;

      if (completedChannels.length === nextSelectedTargets.length) {
        await persistActivation({
          publish_status: "completed",
          publish_completed_channels: completedChannels,
          publish_failed_channels: [],
          publish_skip_reason: null,
        });
        return;
      }

      if (terminalCount === nextSelectedTargets.length && failedChannels.length > 0) {
        await persistActivation({
          publish_status: "failed",
          publish_completed_channels: completedChannels,
          publish_failed_channels: failedChannels,
        });
        return;
      }

      if (nextProject.status === "publishing") {
        await persistActivation({
          publish_status: "queued",
          publish_completed_channels: completedChannels,
          publish_failed_channels: failedChannels,
        });
      }
    },
    [activation.publish_targets, persistActivation]
  );

  const loadProject = useCallback(async () => {
    if (!projectId) return;

    setLoadingProject(true);
    try {
      const response = await fetch(`/api/studio/projects/${projectId}`, {
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || "Failed to load activation project.");
      }

      const nextProject = payload.project as StudioProject;
      setProject(nextProject);
      await syncPublicationState(nextProject);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load activation project.");
    } finally {
      setLoadingProject(false);
    }
  }, [projectId, syncPublicationState]);

  useEffect(() => {
    if (!projectId) return;
    void loadProject();
  }, [loadProject, projectId]);

  useEffect(() => {
    if (!initialError) return;
    setError(initialError);
  }, [initialError]);

  useEffect(() => {
    latestIncomingVideoUrlRef.current = incomingPreviewVideoUrl;
  }, [incomingPreviewVideoUrl]);

  useEffect(() => {
    if (!incomingPreviewVideoUrl) {
      renderVideoUrlRef.current = null;
      setRenderVideoUrl(null);
      return;
    }

    const currentRenderIdentity = normalizeVideoIdentity(renderVideoUrlRef.current);
    if (currentRenderIdentity === incomingVideoIdentity && renderVideoUrlRef.current) {
      return;
    }

    renderVideoUrlRef.current = incomingPreviewVideoUrl;
    setRenderVideoUrl(incomingPreviewVideoUrl);
  }, [incomingPreviewVideoUrl, incomingVideoIdentity]);

  useEffect(() => {
    const shouldPoll = Boolean(projectId) && project?.status === "publishing";

    if (!shouldPoll) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollTimerRef.current = setInterval(() => {
      void loadProject();
    }, 4000);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [loadProject, project?.status, projectId]);

  const handleToggleTarget = async (channel: Channel) => {
    const nextTargets = selectedTargets.includes(channel)
      ? selectedTargets.filter((entry: Channel) => entry !== channel)
      : [...selectedTargets, channel];

    setError(null);
    await persistActivation({
      publish_targets: nextTargets,
      publish_status: nextTargets.length === 0 ? null : activation.publish_status,
    });
  };

  const handleConnect = async (channel: Channel) => {
    const route =
      channel === "instagram"
        ? "/api/social/instagram/connect"
        : "/api/social/facebook/connect";

    const response = await fetch(route, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        returnTo: createOnboardingReturnTo(4),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.url) {
      throw new Error(payload?.error || `Failed to connect ${channel}.`);
    }

    window.location.href = payload.url as string;
  };

  const handlePublish = async () => {
    if (!projectId) {
      setError("Generate a video before publishing.");
      return;
    }
    if (selectedTargets.length === 0) {
      setError("Select at least one platform or skip for now.");
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const response = await fetch(`/api/studio/projects/${projectId}/publish`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channels: selectedTargets,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = String(payload?.code || "").trim().toLowerCase();
        throw new Error(
          mapStudioErrorCodeToMessage(code, payload?.error || "Failed to queue publish.")
        );
      }

      await persistActivation({
        publish_status: "queued",
        publish_completed_channels: [],
        publish_failed_channels: [],
      });
      await loadProject();
    } catch (publishError) {
      setError(publishError instanceof Error ? publishError.message : "Publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  const handleSkip = async () => {
    await persistActivation({
      publish_status: "skipped",
      publish_skip_reason: "user_skipped",
      publish_targets: selectedTargets,
    });
    onSkip();
  };

  const channelConnections = project?.channel_connections || {
    instagram: false,
    facebook: false,
  };
  const allSelectedConnected =
    selectedTargets.length > 0 &&
    selectedTargets.every((channel: Channel) => channelConnections[channel]);
  const selectedPublications = selectedTargets
    .map((channel: Channel) => latestPublicationByChannel(project?.publications, channel))
    .filter((publication): publication is StudioPublication => Boolean(publication));
  const publishComplete =
    selectedTargets.length > 0 &&
    selectedPublications.length === selectedTargets.length &&
    selectedPublications.every((publication: StudioPublication) => publication.status === "succeeded");
  const publishFailed =
    activation.publish_status === "failed" ||
    selectedPublications.some((publication: StudioPublication) => publication.status === "failed");
  const hasPreviewVideo = Boolean(renderVideoUrl || project?.preview_video_url);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
          <Instagram className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">Connect to Post Your Video</h2>
          <p className="text-sm text-text-muted">
            Posting is optional. Stay in onboarding, connect the platforms you want, and publish in one batched action.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="space-y-4">
          {CHANNELS.map(({ id, label, Icon }) => {
            const connected = channelConnections[id];
            const selected = selectedTargets.includes(id);
            const publication = latestPublicationByChannel(project?.publications, id);

            return (
              <div key={id} className="rounded-2xl border border-border bg-surface-light/60 p-4">
                <div className="flex items-center gap-4">
                  <label className="flex cursor-pointer items-center">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => {
                        void handleToggleTarget(id);
                      }}
                      className="h-4 w-4 rounded border-border text-primary"
                    />
                  </label>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-background/70">
                    <Icon className="h-5 w-5 text-text-primary" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium text-text-primary">{label}</h3>
                      <span className={`badge ${connected ? "badge-success" : ""}`}>
                        {connected ? "Connected" : "Not connected"}
                      </span>
                      {publication ? (
                        <span className={`badge ${publication.status === "succeeded" ? "badge-success" : publication.status === "failed" ? "badge-error" : ""}`}>
                          {publication.status}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm text-text-secondary">
                      {connected
                        ? `Settro is ready to publish to ${label}.`
                        : `Connect ${label} without leaving onboarding.`}
                    </p>
                    {publication?.platform_permalink ? (
                      <a
                        href={publication.platform_permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-2 text-sm text-primary hover:underline"
                      >
                        View live post
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    ) : null}
                    {publication?.failure_message ? (
                      <p className="mt-2 text-sm text-error">{publication.failure_message}</p>
                    ) : null}
                  </div>
                  {!connected ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        void handleConnect(id).catch((connectError) => {
                          setError(
                            connectError instanceof Error
                              ? connectError.message
                              : `Failed to connect ${label}.`
                          );
                        });
                      }}
                    >
                      Connect
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-4">
          <div className="rounded-[28px] border border-border bg-slate-950/95 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.28)]">
            <div className="mx-auto aspect-[9/16] w-full max-w-[360px] overflow-hidden rounded-[24px] bg-slate-900">
              {renderVideoUrl ? (
                <video
                  src={renderVideoUrl}
                  className="h-full w-full object-cover"
                  controls
                  autoPlay
                  loop
                  muted
                  playsInline
                  onLoadedData={(event) => {
                    void event.currentTarget.play().catch(() => {});
                  }}
                  onError={() => {
                    const latestIncomingUrl = latestIncomingVideoUrlRef.current;
                    if (!latestIncomingUrl || latestIncomingUrl === renderVideoUrlRef.current) {
                      return;
                    }

                    renderVideoUrlRef.current = latestIncomingUrl;
                    setRenderVideoUrl(latestIncomingUrl);
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-slate-900 text-center">
                  <div className="space-y-3 px-8">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/10">
                      <Loader2 className="h-6 w-6 animate-spin text-white/80" />
                    </div>
                    <p className="text-sm text-white/75">Video preview will appear here when ready.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-text-primary">
            Onboarding posts the generated video as-is. You can add branded overlays later in Studio.
          </div>
          <div className="rounded-2xl border border-border bg-surface-light/60 p-4 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">Publish readiness</p>
            <ul className="mt-3 space-y-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className={`h-4 w-4 ${hasPreviewVideo ? "text-primary" : "text-text-muted"}`} />
                Video generation {hasPreviewVideo ? "ready" : "not ready"}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className={`h-4 w-4 ${allSelectedConnected ? "text-primary" : "text-text-muted"}`} />
                Selected channels {allSelectedConnected ? "connected" : "not fully connected"}
              </li>
            </ul>
          </div>
          {error ? (
            <div className="rounded-xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
              {error}
            </div>
          ) : null}
          {publishComplete ? (
            <div className="rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-text-primary">
              Publishing finished successfully. Continue when you’re ready.
            </div>
          ) : null}
          {publishFailed ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              One or more selected platforms failed. Retry publish or continue without posting.
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn btn-secondary"
          disabled={publishing || loadingProject}
        >
          Back
        </button>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              void handleSkip();
            }}
            className="btn btn-secondary inline-flex items-center gap-2"
            disabled={publishing}
          >
            <SkipForward className="h-4 w-4" />
            Skip for now
          </button>
          {publishComplete ? (
            <button type="button" onClick={onNext} className="btn btn-accent min-w-[200px]">
              Continue
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                void handlePublish();
              }}
              disabled={
                publishing ||
                !hasPreviewVideo ||
                selectedTargets.length === 0 ||
                !allSelectedConnected
              }
              className="btn btn-accent min-w-[200px]"
            >
              {publishing ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Publishing
                </span>
              ) : selectedTargets.length > 1 ? (
                "Post Selected Platforms"
              ) : selectedTargets.length === 1 ? (
                `Post to ${selectedTargets[0] === "instagram" ? "Instagram" : "Facebook"}`
              ) : (
                "Post Selected Platforms"
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

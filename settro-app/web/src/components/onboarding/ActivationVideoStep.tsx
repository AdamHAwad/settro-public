"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, SkipForward } from "lucide-react";
import AgentWorkspace from "@/app/(dashboard)/studio/components/AgentWorkspace";
import Canvas from "@/app/(dashboard)/studio/components/Canvas";
import { getGenerationStatusMessage } from "@/app/(dashboard)/studio/studio-helpers";
import { getActivationState, mergeActivationState } from "@/lib/onboarding-flow";
import type {
  StudioAgentMessage,
  StudioAgentStatus,
  StudioCreativePackage,
  StudioProject,
} from "@/lib/studio-types";
import { DEFAULT_STUDIO_TEMPLATE_ID } from "@/lib/studio-templates";
import { mapStudioErrorCodeToMessage } from "@/lib/studio-ux";
import activationVideoSyncPlan from "./activation-video-sync-plan.js";

interface ActivationVideoStepProps {
  data: {
    scraped_brand_data?: Record<string, unknown> | null;
  };
  onUpdate: (updates: Partial<ActivationVideoStepProps["data"]>) => void;
  onSaveCritical?: (updates: Partial<ActivationVideoStepProps["data"]>) => Promise<void> | void;
  onBack: () => void;
  onNext: () => void;
  onContinueWithoutVideo: () => void;
}

const { resolveActivationVideoSyncPlan } = activationVideoSyncPlan;

function extractErrorCode(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const code = String((payload as { code?: unknown }).code || "").trim().toLowerCase();
  return code || null;
}

export default function ActivationVideoStep({
  data,
  onUpdate,
  onSaveCritical,
  onBack,
  onNext,
  onContinueWithoutVideo,
}: ActivationVideoStepProps) {
  const activation = useMemo(
    () => getActivationState(data.scraped_brand_data),
    [data.scraped_brand_data]
  );
  const [project, setProject] = useState<StudioProject | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [startingAgent, setStartingAgent] = useState(false);
  const [sendingAgent, setSendingAgent] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activationRef = useRef(activation);
  const scrapedBrandDataRef = useRef(data.scraped_brand_data);
  const onUpdateRef = useRef(onUpdate);
  const onSaveCriticalRef = useRef(onSaveCritical);
  const autoStartedProjectIdsRef = useRef<Set<string>>(new Set());
  const bootstrapRequestedRef = useRef(false);

  useEffect(() => {
    activationRef.current = activation;
  }, [activation]);

  useEffect(() => {
    scrapedBrandDataRef.current = data.scraped_brand_data;
  }, [data.scraped_brand_data]);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    onSaveCriticalRef.current = onSaveCritical;
  }, [onSaveCritical]);

  const agentMessages = useMemo(
    () => (project?.agent_messages || []) as StudioAgentMessage[],
    [project?.agent_messages]
  );
  const creativePackage = useMemo(
    () => (project?.creative_package || null) as StudioCreativePackage | null,
    [project?.creative_package]
  );
  const agentStatus = useMemo(
    () => ((project?.agent_status || "idle") as StudioAgentStatus),
    [project?.agent_status]
  );
  const agentBusy = startingAgent || sendingAgent || generating;
  const generationStatusMessage = getGenerationStatusMessage(project);
  const hasPublishableVideo = Boolean(
    project?.preview_video_url || project?.last_generation?.source_video_path
  );

  const persistActivation = useCallback(async (updates: Record<string, unknown>) => {
    const nextBrandData = mergeActivationState(scrapedBrandDataRef.current, updates);
    scrapedBrandDataRef.current = nextBrandData;
    activationRef.current = getActivationState(nextBrandData);
    onUpdateRef.current({ scraped_brand_data: nextBrandData });
    if (onSaveCriticalRef.current) {
      await onSaveCriticalRef.current({ scraped_brand_data: nextBrandData });
    }
  }, []);

  const syncProjectState = useCallback(
    async (nextProject: StudioProject) => {
      setProject(nextProject);
      const plan = resolveActivationVideoSyncPlan({
        project: nextProject,
        currentActivation: activationRef.current,
        currentRenderVideoUrl: null,
      });

      if (plan.activationUpdate) {
        await persistActivation(plan.activationUpdate);
      }

      if (plan.generationStatus === "failed" || nextProject.status === "failed") {
        const failureCode =
          String(nextProject.last_generation?.failure_code || "").trim().toLowerCase() ||
          null;
        setError(
          mapStudioErrorCodeToMessage(
            failureCode,
            nextProject.last_generation?.failure_message || "Video generation failed."
          )
        );
        return;
      }

      setError(null);
    },
    [persistActivation]
  );

  const loadProject = useCallback(
    async (projectId: string) => {
      setLoadingProject(true);
      try {
        const response = await fetch(`/api/studio/projects/${projectId}`, {
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload?.error || "Failed to load activation project.");
        }

        await syncProjectState(payload.project as StudioProject);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load activation project."
        );
      } finally {
        setLoadingProject(false);
      }
    },
    [syncProjectState]
  );

  const bootstrapProject = useCallback(async () => {
    if (!activation.selected_image_url) {
      setError("Select a website image first.");
      return;
    }

    setBootstrapping(true);
    setError(null);
    try {
      const response = await fetch("/api/onboarding/activation-project/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          selected_image_url: activation.selected_image_url,
          template_id: DEFAULT_STUDIO_TEMPLATE_ID,
        }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        const code = extractErrorCode(payload);
        throw new Error(
          mapStudioErrorCodeToMessage(
            code,
            payload?.error || "Failed to bootstrap the activation project."
          )
        );
      }

      const projectId = String(payload?.projectId || "").trim();
      if (!projectId) {
        throw new Error("Activation project bootstrap returned no project id.");
      }

      await persistActivation({
        selected_image_url: activation.selected_image_url,
        activation_studio_project_id: projectId,
        video_status: "queued",
        video_skip_reason: null,
        video_preview_acknowledged: false,
      });
      await loadProject(projectId);
    } catch (bootstrapError) {
      setError(
        bootstrapError instanceof Error
          ? bootstrapError.message
          : "Failed to bootstrap the activation project."
      );
    } finally {
      setBootstrapping(false);
    }
  }, [activation.selected_image_url, loadProject, persistActivation]);

  const sendAgentRequest = useCallback(
    async ({ restart = false }: { restart?: boolean } = {}) => {
      if (!project?.id) return;

      setStartingAgent(true);
      try {
        const response = await fetch(`/api/studio/projects/${project.id}/agent/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            restart,
            locale: typeof navigator !== "undefined" ? navigator.language : "en-US",
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const code = extractErrorCode(payload);
          throw new Error(
            mapStudioErrorCodeToMessage(code, payload?.error || "Failed to start agent")
          );
        }
        if (payload?.project) {
          await syncProjectState(payload.project as StudioProject);
        } else {
          await loadProject(project.id);
        }
      } catch (startError) {
        setError(
          startError instanceof Error ? startError.message : "Failed to start agent."
        );
      } finally {
        setStartingAgent(false);
      }
    },
    [loadProject, project?.id, syncProjectState]
  );

  const handleSendAgentMessage = useCallback(
    async (input: { text: string; questionId?: string | null }) => {
      if (!project?.id) return;

      setSendingAgent(true);
      try {
        const response = await fetch(`/api/studio/projects/${project.id}/agent/message`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const code = extractErrorCode(payload);
          throw new Error(
            mapStudioErrorCodeToMessage(code, payload?.error || "Failed to send message")
          );
        }
        if (payload?.project) {
          await syncProjectState(payload.project as StudioProject);
        } else {
          await loadProject(project.id);
        }
      } catch (messageError) {
        setError(
          messageError instanceof Error
            ? messageError.message
            : "Failed to send message."
        );
      } finally {
        setSendingAgent(false);
      }
    },
    [loadProject, project?.id, syncProjectState]
  );

  const handleGenerateFromAgent = useCallback(async () => {
    if (!project?.id) return;

    setGenerating(true);
    try {
      const response = await fetch(`/api/studio/projects/${project.id}/agent/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(payload);
        throw new Error(
          mapStudioErrorCodeToMessage(code, payload?.error || "Failed to queue generation")
        );
      }
      if (payload?.project) {
        await syncProjectState(payload.project as StudioProject);
      } else {
        await loadProject(project.id);
      }
    } catch (generationError) {
      setError(
        generationError instanceof Error
          ? generationError.message
          : "Failed to queue generation."
      );
    } finally {
      setGenerating(false);
    }
  }, [loadProject, project?.id, syncProjectState]);

  const handleSkip = useCallback(async () => {
    setBootstrapping(false);
    setLoadingProject(false);
    setError(null);
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    await persistActivation({
      video_status: "skipped",
      video_skip_reason: "user_skipped",
      video_preview_acknowledged: false,
      publish_status: "skipped",
      publish_skip_reason: "video_skipped",
      publish_targets: [],
      publish_completed_channels: [],
      publish_failed_channels: [],
    });
    onContinueWithoutVideo();
  }, [onContinueWithoutVideo, persistActivation]);

  const handleContinue = useCallback(async () => {
    if (!hasPublishableVideo) return;

    setContinuing(true);
    setError(null);
    try {
      await persistActivation({
        video_preview_acknowledged: true,
      });
      onNext();
    } catch (continueError) {
      setError(
        continueError instanceof Error
          ? continueError.message
          : "Failed to continue to social connections."
      );
    } finally {
      setContinuing(false);
    }
  }, [hasPublishableVideo, onNext, persistActivation]);

  useEffect(() => {
    const projectId = activation.activation_studio_project_id;
    if (!projectId) return;
    void loadProject(projectId);
  }, [activation.activation_studio_project_id, loadProject]);

  useEffect(() => {
    if (
      bootstrapRequestedRef.current ||
      activation.video_status === "succeeded" ||
      activation.video_status === "skipped" ||
      activation.video_status === "failed" ||
      activation.activation_studio_project_id ||
      !activation.selected_image_url
    ) {
      return;
    }

    bootstrapRequestedRef.current = true;
    void bootstrapProject();
  }, [
    activation.activation_studio_project_id,
    activation.selected_image_url,
    activation.video_status,
    bootstrapProject,
  ]);

  useEffect(() => {
    if (!project?.id || !project.input_image_url) return;
    if ((project.agent_messages?.length || 0) > 0) return;
    if (project.agent_status && project.agent_status !== "idle") return;
    if (agentBusy) return;
    if (autoStartedProjectIdsRef.current.has(project.id)) return;

    autoStartedProjectIdsRef.current.add(project.id);
    void sendAgentRequest();
  }, [
    agentBusy,
    project?.agent_messages,
    project?.agent_status,
    project?.id,
    project?.input_image_url,
    sendAgentRequest,
  ]);

  useEffect(() => {
    const shouldPoll = resolveActivationVideoSyncPlan({
      project,
      currentActivation: activation,
      currentRenderVideoUrl: null,
    }).shouldPoll;

    if (!shouldPoll || !project?.id) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollTimerRef.current = setInterval(() => {
      void loadProject(project.id);
    }, 4000);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activation, loadProject, project]);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
        <Canvas
          inputImageUrl={project?.input_image_url || activation.selected_image_url}
          previewVideoUrl={project?.preview_video_url || null}
          generationStatusMessage={generationStatusMessage}
          isGenerating={project?.status === "generating" || bootstrapping || generating}
        />

        {project ? (
          <AgentWorkspace
            activeProject={project}
            agentStatus={agentStatus}
            agentMessages={agentMessages}
            creativePackage={creativePackage}
            agentBusy={agentBusy}
            generationStatusMessage={generationStatusMessage}
            onStartAgent={() => {
              autoStartedProjectIdsRef.current.delete(project.id);
              void sendAgentRequest({ restart: true });
            }}
            onSendAgentMessage={(input) => {
              void handleSendAgentMessage(input);
            }}
            onGenerateFromAgent={() => {
              void handleGenerateFromAgent();
            }}
          />
        ) : (
          <div className="flex min-h-[420px] items-center justify-center rounded-xl border border-border bg-surface/60 px-6 text-center">
            <div className="space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
              <p className="text-sm text-text-secondary">
                {bootstrapping || loadingProject
                  ? "Preparing the Studio workspace for your selected photo."
                  : "Load a food photo to begin working with Studio Agent."}
              </p>
            </div>
          </div>
        )}
      </div>

      {error ? (
        <div className="rounded-xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
          {error}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn btn-secondary"
          disabled={bootstrapping || loadingProject}
        >
          Back
        </button>
        <div className="flex flex-col gap-3 sm:flex-row">
          {!hasPublishableVideo ? (
            <button
              type="button"
              onClick={() => {
                void handleSkip();
              }}
              className="btn btn-secondary inline-flex items-center gap-2"
              disabled={bootstrapping}
            >
              <SkipForward className="h-4 w-4" />
              Continue without video
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              void handleContinue();
            }}
            className="btn btn-accent min-w-[180px]"
            disabled={!hasPublishableVideo || continuing}
          >
            {continuing ? "Continuing..." : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}

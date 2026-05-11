"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type {
  StudioAgentMessage,
  StudioAgentStatus,
  StudioCreativePackage,
  StudioProject,
  StudioQuotaState,
} from "@/lib/studio-types";
import { DEFAULT_STUDIO_TEMPLATE_ID } from "@/lib/studio-templates";
import { buildStudioWebsiteCandidates } from "@/lib/studio-website-import";
import { runWebsiteCrawlJob } from "@/lib/website-crawl-client";
import {
  createDebouncedAutosave,
  deriveStudioStepState,
  mapStudioErrorCodeToMessage,
} from "@/lib/studio-ux";
import {
  extractErrorCode,
  formatQuotaLabel,
  getGenerationStatusMessage,
  phaseFromGuidedState,
  type EditorPhase,
} from "./studio-helpers";
import type { WebsiteCandidate } from "./components/SourcePhase";
import ProjectIndex from "./components/ProjectIndex";
import EditorShell from "./components/EditorShell";

/* ── Local types ── */

type SaveState = "idle" | "queued" | "saving" | "saved" | "retrying";
type ViewMode = "index" | "editor";
type StudioChannel = "instagram" | "facebook";
type DraftPayload = {
  caption: string;
  selected_channels: StudioChannel[];
};

interface StudioProjectsResponse {
  projects: StudioProject[];
  quota: StudioQuotaState | null;
}

function normalizeWebsiteUrl(value: string): string {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function serializeDraftPayload(payload: DraftPayload): string {
  return JSON.stringify({
    caption: String(payload.caption || "").trim(),
    selected_channels: [...payload.selected_channels].sort(),
  });
}

function buildDraftPayload(
  project: StudioProject | null,
  caption: string,
  selectedChannels: StudioChannel[]
): DraftPayload {
  const fallbackChannels =
    Array.isArray(project?.selected_channels) && project.selected_channels.length > 0
      ? (project.selected_channels as StudioChannel[])
      : (["instagram", "facebook"] as StudioChannel[]);

  return {
    caption: String(caption || "").trim(),
    selected_channels:
      selectedChannels.length > 0 ? selectedChannels : fallbackChannels,
  };
}

function isAgentStartupInProgress(project: StudioProject | null): boolean {
  return Boolean(
    project &&
      (project.agent_status === "analyzing" || project.agent_status === "collecting")
  );
}

function findLatestAssistantStartupMessageId(
  messages: StudioAgentMessage[] | null | undefined
): string | null {
  const reversed = [...(Array.isArray(messages) ? messages : [])].reverse();
  const message = reversed.find(
    (current) =>
      current.role === "assistant" &&
      (current.message_type === "message" || current.message_type === "action")
  );

  return typeof message?.id === "string" ? message.id : null;
}

/* ── Component ── */

export default function ReelStudio() {
  /* ── State ── */
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [quota, setQuota] = useState<StudioQuotaState | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("index");
  const [focusedPhase, setFocusedPhase] = useState<EditorPhase>("source");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [websiteCandidates, setWebsiteCandidates] = useState<WebsiteCandidate[]>([]);
  const [websiteScanning, setWebsiteScanning] = useState(false);
  const [websiteImporting, setWebsiteImporting] = useState(false);
  const [websiteError, setWebsiteError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [startingAgent, setStartingAgent] = useState(false);
  const [sendingAgent, setSendingAgent] = useState(false);
  const [caption, setCaption] = useState("");
  const [selectedChannels, setSelectedChannels] = useState<StudioChannel[]>([
    "instagram",
    "facebook",
  ]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  /* ── Refs ── */
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const lastSavedSignatureRef = useRef("");
  const hydratingDraftRef = useRef(false);
  const autosaveControllerRef = useRef<ReturnType<typeof createDebouncedAutosave> | null>(null);
  const autoStartedProjectIdsRef = useRef<Set<string>>(new Set());
  const websiteAutoScanProjectIdsRef = useRef<Set<string>>(new Set());
  const previousStepStatusesRef = useRef<Record<string, string>>({});
  const previousProjectStatusRef = useRef<StudioProject["status"] | null>(null);

  /* ── Derived ── */
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const channelConnections = useMemo(
    () => activeProject?.channel_connections || { instagram: false, facebook: false },
    [activeProject?.channel_connections]
  );
  const agentMessages = useMemo(
    () => (activeProject?.agent_messages || []) as StudioAgentMessage[],
    [activeProject?.agent_messages]
  );
  const creativePackage = useMemo(
    () => (activeProject?.creative_package || null) as StudioCreativePackage | null,
    [activeProject?.creative_package]
  );
  const agentStatus = useMemo(
    () => ((activeProject?.agent_status || "idle") as StudioAgentStatus),
    [activeProject?.agent_status]
  );
  const agentBusy = startingAgent || sendingAgent || generating;
  const hasPublishableVideo = Boolean(
    activeProject?.preview_video_url || activeProject?.last_generation?.source_video_path
  );
  const generationStatusMessage = getGenerationStatusMessage(activeProject);

  const guidedState = useMemo(
    () =>
      deriveStudioStepState({
        hasProject: Boolean(activeProject),
        hasInputImage: Boolean(activeProject?.input_image_url),
        hasPublishableVideo,
        projectStatus: activeProject?.status || "draft",
        selectedChannels,
        channelConnections,
      }),
    [activeProject, channelConnections, hasPublishableVideo, selectedChannels]
  );

  const preflight = guidedState.preflight;
  const quotaLabel = formatQuotaLabel(quota);

  /* ── Data helpers ── */

  const applyProjectToList = useCallback((project: StudioProject) => {
    setProjects((current) => {
      const next = current.filter((e) => e.id !== project.id);
      next.unshift(project);
      return next.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
  }, []);

  const syncDraftFromProject = useCallback((project: StudioProject | null) => {
    if (!project) return;
    hydratingDraftRef.current = true;
    setCaption(String(project.caption || "").trim());
    setSelectedChannels(
      Array.isArray(project.selected_channels) && project.selected_channels.length > 0
        ? (project.selected_channels as StudioChannel[])
        : ["instagram", "facebook"]
    );
    lastSavedSignatureRef.current = serializeDraftPayload(
      buildDraftPayload(
        project,
        String(project.caption || "").trim(),
        Array.isArray(project.selected_channels)
          ? (project.selected_channels as StudioChannel[])
          : ["instagram", "facebook"]
      )
    );
    setSaveState("saved");
    setWebsiteUrl(String(project.website_url || "").trim());
    setWebsiteCandidates(
      Array.isArray(project.website_candidates)
        ? (project.website_candidates as WebsiteCandidate[])
        : []
    );
    setWebsiteError(null);
    window.setTimeout(() => {
      hydratingDraftRef.current = false;
    }, 0);
  }, []);

  const fetchProject = useCallback(async (projectId: string) => {
    const response = await fetch(`/api/studio/projects/${projectId}`, { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = extractErrorCode(data);
      throw new Error(
        mapStudioErrorCodeToMessage(code, data?.error || "Failed to load project")
      );
    }
    const project = data.project as StudioProject;
    applyProjectToList(project);
    return project;
  }, [applyProjectToList]);

  const fetchProjects = useCallback(
    async (preferredProjectId?: string | null, openEditor = false) => {
      const response = await fetch("/api/studio/projects", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as StudioProjectsResponse & {
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to load studio")
        );
      }
      const nextProjects = Array.isArray(data.projects) ? data.projects : [];
      setProjects(nextProjects);
      setQuota(data.quota || null);
      const resolvedActiveProject =
        nextProjects.find((p) => p.id === preferredProjectId) ||
        nextProjects.find((p) => p.id === activeProjectId) ||
        nextProjects[0] ||
        null;
      setActiveProjectId(resolvedActiveProject?.id || null);
      if (resolvedActiveProject) syncDraftFromProject(resolvedActiveProject);
      if (openEditor && resolvedActiveProject) setViewMode("editor");
      setError(null);
      return resolvedActiveProject;
    },
    [activeProjectId, syncDraftFromProject]
  );

  const persistDraft = useCallback(
    async (projectId: string, payload: DraftPayload) => {
      const response = await fetch(`/api/studio/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        const message = mapStudioErrorCodeToMessage(code, data?.error || "Failed to save");
        const err = new Error(message) as Error & { code?: string | null };
        err.code = code;
        throw err;
      }
      if (data?.project) applyProjectToList(data.project as StudioProject);
      lastSavedSignatureRef.current = serializeDraftPayload(payload);
      setError(null);
      return true;
    },
    [applyProjectToList]
  );

  /* ── Effects ── */

  // Initial load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await fetchProjects();
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Failed to load studio");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fetchProjects]);

  // Autosave controller
  useEffect(() => {
    const ctrl = createDebouncedAutosave({
      delayMs: 700,
      retryDelayMs: 1400,
      saveFn: async (input: { projectId: string; payload: DraftPayload }) => {
        await persistDraft(input.projectId, input.payload);
      },
      onStateChange: (state: string) => {
        if (state === "queued") setSaveState("queued");
        else if (state === "saving") setSaveState("saving");
        else if (state === "saved") setSaveState("saved");
        else if (state === "retrying") setSaveState("retrying");
      },
    });
    autosaveControllerRef.current = ctrl;
    return () => { ctrl.cancel(); autosaveControllerRef.current = null; };
  }, [persistDraft]);

  // Autosave scheduling
  useEffect(() => {
    if (!activeProject || !activeProjectId) return;
    if (hydratingDraftRef.current) return;
    const payload = buildDraftPayload(activeProject, caption, selectedChannels);
    const signature = serializeDraftPayload(payload);
    if (signature === lastSavedSignatureRef.current) return;
    autosaveControllerRef.current?.schedule({ projectId: activeProjectId, payload });
  }, [activeProject, activeProjectId, caption, selectedChannels]);

  // Polling
  useEffect(() => {
    if (!activeProject || !activeProjectId) return;
    if (activeProject.status !== "generating" && activeProject.status !== "publishing") return;
    const intervalId = window.setInterval(() => {
      void fetchProject(activeProjectId).catch((e) => console.error("Polling failed", e));
    }, 8000);
    return () => window.clearInterval(intervalId);
  }, [activeProject, activeProjectId, fetchProject]);

  useEffect(() => {
    if (!activeProject || !activeProjectId) return;
    if (!isAgentStartupInProgress(activeProject)) return;

    const initialAssistantMessageId = findLatestAssistantStartupMessageId(
      activeProject.agent_messages as StudioAgentMessage[] | undefined
    );
    let cancelled = false;
    let intervalId = 0;

    const pollStartup = async () => {
      try {
        const project = await fetchProject(activeProjectId);
        if (cancelled) return;

        const startupErrorMessage = String(project.agent_error_message || "").trim() || null;
        const latestAssistantMessageId = findLatestAssistantStartupMessageId(
          project.agent_messages as StudioAgentMessage[] | undefined
        );
        const assistantReplyArrived = initialAssistantMessageId
          ? latestAssistantMessageId != null &&
            latestAssistantMessageId !== initialAssistantMessageId
          : latestAssistantMessageId != null;

        if (startupErrorMessage) {
          setError(startupErrorMessage);
        }

        if (
          startupErrorMessage ||
          !isAgentStartupInProgress(project) ||
          assistantReplyArrived
        ) {
          window.clearInterval(intervalId);
        }
      } catch (pollError) {
        if (!cancelled) {
          console.error("Agent startup polling failed", pollError);
        }
      }
    };

    intervalId = window.setInterval(() => {
      void pollStartup();
    }, 3000);
    void pollStartup();

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeProject, activeProjectId, fetchProject]);

  // Save state auto-clear
  useEffect(() => {
    if (saveState !== "saved") return;
    const t = window.setTimeout(() => setSaveState("idle"), 1400);
    return () => window.clearTimeout(t);
  }, [saveState]);

  useEffect(() => {
    if (viewMode !== "editor") return;
    if (!activeProjectId || !activeProject) return;
    const storedWebsiteUrl = String(activeProject.website_url || "").trim();
    const hasStoredCandidates =
      Array.isArray(activeProject.website_candidates) &&
      activeProject.website_candidates.length > 0;
    if (!storedWebsiteUrl || hasStoredCandidates) return;
    if (websiteScanning || websiteImporting) return;
    if (websiteAutoScanProjectIdsRef.current.has(activeProjectId)) return;

    websiteAutoScanProjectIdsRef.current.add(activeProjectId);
    void (async () => {
      setWebsiteScanning(true);
      setWebsiteError(null);
      try {
        const data = await runWebsiteCrawlJob({
          restaurantId: activeProject.restaurant_id,
          websiteUrl: normalizeWebsiteUrl(storedWebsiteUrl),
          purpose: "studio_refresh",
        });
        if (data?.status !== "succeeded") {
          throw new Error(
            String(data?.errorMessage || "Failed to analyze website")
          );
        }

        const nextCandidates = buildStudioWebsiteCandidates(
          (data?.brandData || null) as Record<string, unknown> | null
        );
        setWebsiteUrl(String(data?.website_url || normalizeWebsiteUrl(storedWebsiteUrl)));
        setWebsiteCandidates(nextCandidates);
        await fetchProject(activeProjectId);
      } catch (e) {
        setWebsiteError(
          e instanceof Error ? e.message : "Failed to analyze website"
        );
      } finally {
        setWebsiteScanning(false);
      }
    })();
  }, [
    activeProject,
    activeProjectId,
    fetchProject,
    viewMode,
    websiteImporting,
    websiteScanning,
  ]);

  // Success message auto-clear
  useEffect(() => {
    if (!successMessage) return;
    const t = window.setTimeout(() => setSuccessMessage(null), 2800);
    return () => window.clearTimeout(t);
  }, [successMessage]);

  useEffect(() => {
    const startupErrorMessage = String(activeProject?.agent_error_message || "").trim();
    if (startupErrorMessage) {
      setError(startupErrorMessage);
    }
  }, [activeProject?.agent_error_message]);

  // Detect publish completion
  useEffect(() => {
    if (!activeProject) return;
    const prev = previousProjectStatusRef.current;
    if (prev && prev !== activeProject.status && activeProject.status === "published") {
      setSuccessMessage("Published");
    }
    previousProjectStatusRef.current = activeProject.status;
  }, [activeProject]);

  // Phase auto-advance
  useEffect(() => {
    const previous = previousStepStatusesRef.current;
    const current = Object.fromEntries(
      guidedState.steps.map((step) => [step.id, step.status])
    );
    const focusedStatus = current[focusedPhase];
    const previousFocusedStatus = previous[focusedPhase];

    if (!focusedStatus || focusedStatus === "locked") {
      setFocusedPhase(phaseFromGuidedState(guidedState));
    } else if (
      previousFocusedStatus &&
      previousFocusedStatus !== "complete" &&
      focusedStatus === "complete" &&
      guidedState.activeStepId !== focusedPhase
    ) {
      setFocusedPhase(phaseFromGuidedState(guidedState));
    }

    previousStepStatusesRef.current = current;
  }, [focusedPhase, guidedState]);

  // Agent auto-start
  useEffect(() => {
    if (viewMode !== "editor") return;
    if (!activeProjectId || !activeProject?.input_image_url) return;
    if (String(activeProject.agent_error_message || "").trim()) return;
    if ((activeProject.agent_messages?.length || 0) > 0) return;
    if (activeProject.agent_status && activeProject.agent_status !== "idle") return;
    if (startingAgent || sendingAgent || generating) return;
    if (autoStartedProjectIdsRef.current.has(activeProjectId)) return;

    autoStartedProjectIdsRef.current.add(activeProjectId);
    void (async () => {
      try {
        setStartingAgent(true);
        const response = await fetch(`/api/studio/projects/${activeProjectId}/agent/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locale: typeof navigator !== "undefined" ? navigator.language : "en-US",
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const code = extractErrorCode(data);
          throw new Error(
            mapStudioErrorCodeToMessage(code, data?.error || "Failed to start agent")
          );
        }
        if (data?.project) applyProjectToList(data.project as StudioProject);
        else await fetchProject(activeProjectId);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to start agent");
      } finally {
        setStartingAgent(false);
      }
    })();
  }, [activeProject, activeProjectId, applyProjectToList, viewMode, fetchProject, generating, sendingAgent, startingAgent]);

  /* ── Handlers ── */

  const handleCreateProject = useCallback(async () => {
    setCreating(true);
    try {
      const response = await fetch("/api/studio/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: DEFAULT_STUDIO_TEMPLATE_ID,
          caption: "",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to create project")
        );
      }
      const project = data.project as StudioProject;
      setActiveProjectId(project.id);
      applyProjectToList(project);
      syncDraftFromProject(project);
      setViewMode("editor");
      setFocusedPhase("source");
      setSuccessMessage("Project created");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  }, [applyProjectToList, syncDraftFromProject]);

  const handleSelectProject = useCallback(
    (project: StudioProject) => {
      setActiveProjectId(project.id);
      syncDraftFromProject(project);
      setViewMode("editor");
      const derived = deriveStudioStepState({
        hasProject: true,
        hasInputImage: Boolean(project.input_image_url),
        hasPublishableVideo: Boolean(
          project.preview_video_url || project.last_generation?.source_video_path
        ),
        projectStatus: project.status,
        selectedChannels:
          Array.isArray(project.selected_channels) && project.selected_channels.length > 0
            ? project.selected_channels
            : ["instagram", "facebook"],
        channelConnections: project.channel_connections || { instagram: false, facebook: false },
      });
      setFocusedPhase(phaseFromGuidedState(derived));
    },
    [syncDraftFromProject]
  );

  const handleRenameProject = useCallback(
    async (projectId: string, title: string) => {
      const response = await fetch(`/api/studio/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to rename project")
        );
      }
      if (data?.project) {
        applyProjectToList(data.project as StudioProject);
      } else {
        await fetchProject(projectId);
      }
      setError(null);
    },
    [applyProjectToList, fetchProject]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      const response = await fetch(`/api/studio/projects/${projectId}`, {
        method: "DELETE",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to delete project")
        );
      }

      setProjects((current) => current.filter((project) => project.id !== projectId));
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
        setViewMode("index");
      }
      setError(null);
    },
    [activeProjectId]
  );

  const handleBackToProjects = useCallback(() => {
    setViewMode("index");
  }, []);

  const handlePhaseClick = useCallback(
    (phase: EditorPhase) => {
      const step = guidedState.steps.find((s) => s.id === phase);
      if (!step || step.status === "locked") return;
      setFocusedPhase(phase);
    },
    [guidedState.steps]
  );

  const handleUploadInput = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file || !activeProjectId) return;
      setUploading(true);
      try {
        const uploadUrlResponse = await fetch(
          `/api/studio/projects/${activeProjectId}/input-upload-url`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mimeType: file.type }),
          }
        );
        const uploadUrlPayload = await uploadUrlResponse.json().catch(() => ({}));
        if (!uploadUrlResponse.ok) {
          const code = extractErrorCode(uploadUrlPayload);
          throw new Error(
            mapStudioErrorCodeToMessage(code, uploadUrlPayload?.error || "Failed to prepare upload")
          );
        }
        const uploadResponse = await fetch(uploadUrlPayload.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type, "x-upsert": "true" },
          body: file,
        });
        if (!uploadResponse.ok) throw new Error("Image upload failed");
        await fetchProject(activeProjectId);
        autoStartedProjectIdsRef.current.delete(activeProjectId);
        setFocusedPhase("generate");
        setWebsiteCandidates([]);
        setSuccessMessage("Image uploaded");
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setUploading(false);
        event.target.value = "";
      }
    },
    [activeProjectId, fetchProject]
  );

  const handleRefreshWebsiteImages = useCallback(async () => {
    if (!activeProject) return;
    const storedWebsiteUrl = String(activeProject.website_url || websiteUrl || "").trim();
    if (!storedWebsiteUrl) {
      setWebsiteError("No website URL is saved for this restaurant.");
      return;
    }
    setWebsiteScanning(true);
    setWebsiteError(null);
    websiteAutoScanProjectIdsRef.current.add(activeProject.id);
    try {
      const data = await runWebsiteCrawlJob({
        restaurantId: activeProject.restaurant_id,
        websiteUrl: normalizeWebsiteUrl(storedWebsiteUrl),
        purpose: "studio_refresh",
        force: true,
      });
      if (data?.status !== "succeeded") {
        throw new Error(
          String(data?.errorMessage || "Failed to analyze website")
        );
      }
      const candidates = buildStudioWebsiteCandidates(
        (data?.brandData || null) as Record<string, unknown> | null
      );
      if (candidates.length === 0) {
        setWebsiteCandidates([]);
        setWebsiteError("No usable food photos found on that website.");
        return;
      }
      setWebsiteCandidates(candidates);
      setWebsiteUrl(
        String(data?.website_url || normalizeWebsiteUrl(storedWebsiteUrl))
      );
      await fetchProject(activeProject.id);
    } catch (e) {
      setWebsiteError(e instanceof Error ? e.message : "Failed to analyze website");
    } finally {
      setWebsiteScanning(false);
    }
  }, [activeProject, fetchProject, websiteUrl]);

  const handleImportCandidate = useCallback(
    async (candidateUrl: string, target: "primary") => {
      if (!activeProjectId) return;
      setWebsiteImporting(true);
      setWebsiteError(null);
      try {
        const response = await fetch(
          `/api/studio/projects/${activeProjectId}/website-import`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageUrl: candidateUrl,
              websiteUrl: normalizeWebsiteUrl(websiteUrl),
              target,
            }),
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const code = extractErrorCode(data);
          throw new Error(
            mapStudioErrorCodeToMessage(code, data?.error || "Failed to import image")
          );
        }
        await fetchProject(activeProjectId);
        autoStartedProjectIdsRef.current.delete(activeProjectId);
        setFocusedPhase("generate");
        setSuccessMessage("Website image imported");
      } catch (e) {
        setWebsiteError(e instanceof Error ? e.message : "Failed to import image");
      } finally {
        setWebsiteImporting(false);
      }
    },
    [activeProjectId, fetchProject, websiteUrl]
  );

  const handleSendAgentMessage = useCallback(
    async (input: { text: string; questionId?: string | null }) => {
      if (!activeProjectId) return;
      setSendingAgent(true);
      try {
        const response = await fetch(
          `/api/studio/projects/${activeProjectId}/agent/message`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(input),
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const code = extractErrorCode(data);
          throw new Error(
            mapStudioErrorCodeToMessage(code, data?.error || "Failed to send message")
          );
        }
        if (data?.project) applyProjectToList(data.project as StudioProject);
        else await fetchProject(activeProjectId);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to send message");
      } finally {
        setSendingAgent(false);
      }
    },
    [activeProjectId, applyProjectToList, fetchProject]
  );

  const handleStartAgent = useCallback(async () => {
    if (!activeProject) return;
    autoStartedProjectIdsRef.current.delete(activeProject.id);
    setStartingAgent(true);
    try {
      const response = await fetch(`/api/studio/projects/${activeProject.id}/agent/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restart: true,
          locale: typeof navigator !== "undefined" ? navigator.language : "en-US",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to restart agent")
        );
      }
      if (data?.project) applyProjectToList(data.project as StudioProject);
      else await fetchProject(activeProject.id);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to restart agent");
    } finally {
      setStartingAgent(false);
    }
  }, [activeProject, applyProjectToList, fetchProject]);

  const handleGenerateFromAgent = useCallback(async () => {
    if (!activeProjectId) return;
    setGenerating(true);
    try {
      const payload = buildDraftPayload(activeProject, caption, selectedChannels);
      await persistDraft(activeProjectId, payload);
      const response = await fetch(`/api/studio/projects/${activeProjectId}/agent/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to queue generation")
        );
      }
      if (data?.project) applyProjectToList(data.project as StudioProject);
      else await fetchProject(activeProjectId);
      setSuccessMessage("Generation queued");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  }, [activeProject, activeProjectId, applyProjectToList, caption, fetchProject, persistDraft, selectedChannels]);

  const handlePublish = useCallback(async () => {
    if (!activeProjectId) return;
    setPublishing(true);
    try {
      const payload = buildDraftPayload(activeProject, caption, selectedChannels);
      await persistDraft(activeProjectId, payload);
      const response = await fetch(`/api/studio/projects/${activeProjectId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channels: selectedChannels }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractErrorCode(data);
        throw new Error(
          mapStudioErrorCodeToMessage(code, data?.error || "Failed to queue publish")
        );
      }
      await fetchProject(activeProjectId);
      setSuccessMessage("Queued for publishing");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  }, [activeProject, activeProjectId, caption, fetchProject, persistDraft, selectedChannels]);

  const handleChannelToggle = useCallback(
    (channel: StudioChannel, checked: boolean) => {
      setSelectedChannels((current) => {
        if (checked) return current.includes(channel) ? current : [...current, channel];
        return current.filter((e) => e !== channel);
      });
    },
    []
  );

  /* ── Save state label ── */
  const saveStateLabel =
    saveState === "saving"
      ? "Saving…"
      : saveState === "retrying"
        ? "Retrying…"
        : saveState === "saved"
          ? "Saved"
          : null;

  /* ── Render ── */

  if (loading) {
    return (
      <div className="flex min-h-[calc(100dvh-11rem)] items-center justify-center">
        <span className="inline-flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Studio
        </span>
      </div>
    );
  }

  if (viewMode === "index" || !activeProject) {
    return (
      <ProjectIndex
        projects={projects}
        quota={quota}
        creating={creating}
        onCreateProject={handleCreateProject}
        onSelectProject={handleSelectProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
      />
    );
  }

  return (
    <EditorShell
      activeProject={activeProject}
      phase={focusedPhase}
      saveStateLabel={saveStateLabel}
      error={error}
      successMessage={successMessage}
      quotaLabel={quotaLabel}
      onBackToProjects={handleBackToProjects}
      onPhaseClick={handlePhaseClick}
      generationStatusMessage={generationStatusMessage}
      /* Source */
      uploading={uploading}
      websiteUrl={websiteUrl}
      websiteCandidates={websiteCandidates}
      websiteScanning={websiteScanning}
      websiteImporting={websiteImporting}
      websiteError={websiteError}
      onRefreshWebsiteImages={handleRefreshWebsiteImages}
      onImportCandidate={handleImportCandidate}
      onUploadImage={handleUploadInput}
      uploadInputRef={uploadInputRef}
      /* Generate */
      agentStatus={agentStatus}
      agentMessages={agentMessages}
      creativePackage={creativePackage}
      agentBusy={agentBusy}
      onStartAgent={handleStartAgent}
      onSendAgentMessage={handleSendAgentMessage}
      onGenerateFromAgent={handleGenerateFromAgent}
      /* Publish */
      caption={caption}
      preflight={preflight}
      publishing={publishing}
      selectedChannels={selectedChannels}
      channelConnections={channelConnections}
      onCaptionChange={setCaption}
      onChannelToggle={handleChannelToggle}
      onPublish={handlePublish}
    />
  );
}

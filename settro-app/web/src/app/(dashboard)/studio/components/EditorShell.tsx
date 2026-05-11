"use client";

import type { ChangeEvent, RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type {
  StudioAgentMessage,
  StudioAgentStatus,
  StudioCreativePackage,
  StudioProject,
} from "@/lib/studio-types";
import type { deriveStudioPreflightState } from "@/lib/studio-ux";
import type { EditorPhase } from "../studio-helpers";
import type { WebsiteCandidate } from "./SourcePhase";

import Canvas from "./Canvas";
import StatusRail from "./StatusRail";
import SourcePhase from "./SourcePhase";
import AgentWorkspace from "./AgentWorkspace";
import PublishPhase from "./PublishPhase";

interface EditorShellProps {
  /* Project */
  activeProject: StudioProject;
  phase: EditorPhase;

  /* Status rail */
  saveStateLabel: string | null;
  error: string | null;
  successMessage: string | null;
  quotaLabel: string;
  onBackToProjects: () => void;
  onPhaseClick: (phase: EditorPhase) => void;

  /* Canvas */
  generationStatusMessage: string | null;

  /* Source phase */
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

  /* Generate phase */
  agentStatus: StudioAgentStatus;
  agentMessages: StudioAgentMessage[];
  creativePackage: StudioCreativePackage | null;
  agentBusy: boolean;
  onStartAgent: () => void;
  onSendAgentMessage: (input: { text: string; questionId?: string | null }) => void;
  onGenerateFromAgent: () => void;

  /* Publish phase */
  caption: string;
  preflight: ReturnType<typeof deriveStudioPreflightState>;
  publishing: boolean;
  selectedChannels: Array<"instagram" | "facebook">;
  channelConnections: { instagram: boolean; facebook: boolean };
  onCaptionChange: (value: string) => void;
  onChannelToggle: (channel: "instagram" | "facebook", checked: boolean) => void;
  onPublish: () => void;
}

export default function EditorShell(props: EditorShellProps) {
  const {
    activeProject,
    phase,
    saveStateLabel,
    error,
    successMessage,
    quotaLabel,
    onBackToProjects,
    onPhaseClick,
    generationStatusMessage,
    // Source props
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
    // Generate props
    agentStatus,
    agentMessages,
    creativePackage,
    agentBusy,
    onStartAgent,
    onSendAgentMessage,
    onGenerateFromAgent,
    // Publish props
    caption,
    preflight,
    publishing,
    selectedChannels,
    channelConnections,
    onCaptionChange,
    onChannelToggle,
    onPublish,
  } = props;

  const handlePhaseClick = (p: string) => {
    if (p === "source" || p === "generate" || p === "publish") {
      onPhaseClick(p as EditorPhase);
    }
  };

  return (
    <div className="space-y-4">
      {/* ── Status rail ── */}
      <StatusRail
        phase={phase}
        saveStateLabel={saveStateLabel}
        error={error}
        successMessage={successMessage}
        onBackToProjects={onBackToProjects}
        onPhaseClick={handlePhaseClick}
        quotaLabel={quotaLabel}
      />

      {/* ── Two-column layout ── */}
      <div className="grid gap-6 lg:grid-cols-[minmax(280px,0.42fr)_minmax(0,1fr)]">
        {/* Canvas (sticky left) */}
        <Canvas
          inputImageUrl={activeProject.input_image_url || null}
          previewVideoUrl={activeProject.preview_video_url || null}
          generationStatusMessage={generationStatusMessage}
          isGenerating={activeProject.status === "generating"}
        />

        {/* Workspace (scrollable right) */}
        <div className="min-h-[calc(100dvh-10rem)]">
          <AnimatePresence mode="wait">
            {phase === "source" && (
              <motion.div key="source" exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <SourcePhase
                  activeProject={activeProject}
                  uploading={uploading}
                  websiteUrl={websiteUrl}
                  websiteCandidates={websiteCandidates}
                  websiteScanning={websiteScanning}
                  websiteImporting={websiteImporting}
                  websiteError={websiteError}
                  onRefreshWebsiteImages={onRefreshWebsiteImages}
                  onImportCandidate={onImportCandidate}
                  onUploadImage={onUploadImage}
                  uploadInputRef={uploadInputRef}
                />
              </motion.div>
            )}

            {phase === "generate" && (
              <motion.div key="generate" exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <AgentWorkspace
                  activeProject={activeProject}
                  agentStatus={agentStatus}
                  agentMessages={agentMessages}
                  creativePackage={creativePackage}
                  agentBusy={agentBusy}
                  generationStatusMessage={generationStatusMessage}
                  onStartAgent={onStartAgent}
                  onSendAgentMessage={onSendAgentMessage}
                  onGenerateFromAgent={onGenerateFromAgent}
                />
              </motion.div>
            )}

            {phase === "publish" && (
              <motion.div key="publish" exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <PublishPhase
                  activeProject={activeProject}
                  caption={caption}
                  preflight={preflight}
                  publishing={publishing}
                  saveStateLabel={saveStateLabel}
                  selectedChannels={selectedChannels}
                  channelConnections={channelConnections}
                  onCaptionChange={onCaptionChange}
                  onChannelToggle={onChannelToggle}
                  onPublish={onPublish}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Screen reader announcements */}
      <div aria-live="polite" className="sr-only">
        {successMessage || generationStatusMessage || (saveStateLabel ? `Save: ${saveStateLabel}` : null)}
      </div>
    </div>
  );
}

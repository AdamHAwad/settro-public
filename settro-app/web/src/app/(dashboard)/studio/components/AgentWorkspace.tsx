"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Loader2, RefreshCw, Send, Sparkles } from "lucide-react";
import type {
  StudioAgentMessage,
  StudioAgentStatus,
  StudioCreativePackage,
  StudioProject,
} from "@/lib/studio-types";

interface AgentWorkspaceProps {
  activeProject: StudioProject;
  agentStatus: StudioAgentStatus;
  agentMessages: StudioAgentMessage[];
  creativePackage: StudioCreativePackage | null;
  agentBusy: boolean;
  generationStatusMessage: string | null;
  onStartAgent: () => void;
  onSendAgentMessage: (input: { text: string; questionId?: string | null }) => void;
  onGenerateFromAgent: () => void;
}

function agentStatusCopy(agentStatus: StudioAgentStatus): string {
  switch (agentStatus) {
    case "analyzing": return "Analyzing your photo";
    case "collecting": return "Building the concept";
    case "ready_to_generate": return "Ready to generate";
    case "generating": return "Creating the video";
    case "post_generate": return "Wrapping up";
    default: return "Waiting";
  }
}

const MSG_VARIANTS = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0 },
};

const PHASE_ENTER = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.25, 0.1, 0.25, 1] as [number, number, number, number] },
};

export default function AgentWorkspace({
  activeProject,
  agentStatus,
  agentMessages,
  creativePackage,
  agentBusy,
  generationStatusMessage,
  onStartAgent,
  onSendAgentMessage,
  onGenerateFromAgent,
}: AgentWorkspaceProps) {
  const [input, setInput] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const inputImageReady = Boolean(activeProject.input_image_url);
  const isStartupPending =
    agentStatus === "analyzing" || agentStatus === "collecting";

  const lastAssistantMessage = useMemo(() => {
    const reversed = [...agentMessages].reverse();
    return (
      reversed.find(
        (m) =>
          m.role === "assistant" &&
          (m.message_type === "message" || m.message_type === "action")
      ) || null
    );
  }, [agentMessages]);

  const statusEvents = useMemo(() => {
    const seen = new Set<string>();
    return agentMessages
      .filter((m) => m.role === "system" && m.message_type === "status")
      .map((m) => String(m.content || "").trim())
      .filter((content) => {
        if (!content || seen.has(content)) return false;
        seen.add(content);
        return true;
      });
  }, [agentMessages]);

  const transcriptMessages = useMemo(
    () => agentMessages.filter((m) => !(m.role === "system" && m.message_type === "status")),
    [agentMessages]
  );

  const chipQuestionId = lastAssistantMessage?.question_id || null;
  const canGenerate = Boolean(
    creativePackage?.ready_to_generate ||
    lastAssistantMessage?.action_id === "generate"
  );

  const plannedBeats = activeProject.creative_package?.shot_plan?.length
    ? activeProject.creative_package.shot_plan
    : null;

  const hasVideo = Boolean(
    activeProject.preview_video_url || activeProject.last_generation?.source_video_path
  );

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [agentMessages.length]);

  const handleSubmit = () => {
    const message = input.trim();
    if (!message || agentBusy || isStartupPending) return;
    onSendAgentMessage({ text: message, questionId: chipQuestionId });
    setInput("");
  };

  return (
    <motion.div {...PHASE_ENTER} className="space-y-5">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-text-primary">
            Generate
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {hasVideo
              ? "Your reel is ready. Regenerate or refine from the same source."
              : "Direct the agent, lock the concept, then generate."}
          </p>
        </div>

        {/* Restart */}
        {agentMessages.length > 0 && (
          <button
            type="button"
            onClick={onStartAgent}
            disabled={agentBusy || isStartupPending}
            className="flex items-center gap-1 text-xs font-medium text-text-muted transition hover:text-text-primary"
          >
            <RefreshCw className="h-3 w-3" />
            Restart
          </button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(220px,0.4fr)]">
        {/* ── Transcript / Agent ── */}
        <div className="flex min-h-[400px] flex-col rounded-xl border border-border bg-surface/60">
          {/* Agent status bar */}
          <div className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/12 text-primary">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-text-primary">Studio Agent</p>
              <p className="text-[10px] text-text-muted">{agentStatusCopy(agentStatus)}</p>
            </div>
          </div>

          {/* Progress pills */}
          {statusEvents.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-border/40 px-4 py-2">
              {statusEvents.map((status) => (
                <span
                  key={status}
                  className="inline-flex items-center gap-1 rounded-md bg-primary/8 px-2 py-0.5 text-[10px] font-medium text-text-secondary"
                >
                  <CheckCircle2 className="h-3 w-3 text-primary" />
                  {status}
                </span>
              ))}
            </div>
          )}

          {/* Content area */}
          {!inputImageReady ? (
            <div className="flex flex-1 items-center justify-center px-6 py-8">
              <p className="max-w-xs text-center text-sm leading-relaxed text-text-secondary">
                Upload a food photo to start. The agent will study it, use your
                restaurant context, and ask a few questions before generating.
              </p>
            </div>
          ) : agentMessages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-8">
              <p className="max-w-xs text-center text-sm leading-relaxed text-text-secondary">
                The agent will analyze the dish, build a strong 9-second concept,
                then generate when you&apos;re ready.
              </p>
              <button
                type="button"
                className="btn btn-accent"
                onClick={onStartAgent}
                disabled={agentBusy || isStartupPending}
              >
                {agentBusy || isStartupPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="mr-2 h-4 w-4" />
                )}
                Start with this photo
              </button>
            </div>
          ) : (
            <>
              {/* Transcript */}
              <div
                className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
                aria-label="Studio agent transcript"
              >
                <motion.div
                  className="flex flex-col gap-2.5"
                  initial="hidden"
                  animate="show"
                  transition={{ staggerChildren: 0.06 }}
                >
                  {transcriptMessages.map((message) => {
                    const isAssistant = message.role === "assistant";
                    const isSystem = message.role === "system";
                    return (
                      <motion.div
                        key={message.id}
                        variants={MSG_VARIANTS}
                        className={`max-w-[88%] ${isAssistant || isSystem ? "mr-auto" : "ml-auto"}`}
                      >
                        <div
                          className={`
                            rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed
                            ${isSystem ? "bg-primary/8 text-text-secondary text-xs font-medium uppercase tracking-wide" : ""}
                            ${isAssistant ? "rounded-tl-sm bg-surface-light text-text-primary" : ""}
                            ${!isAssistant && !isSystem ? "rounded-tr-sm bg-primary text-white" : ""}
                          `}
                        >
                          {message.content}
                        </div>
                      </motion.div>
                    );
                  })}
                  <div ref={transcriptEndRef} />
                </motion.div>
              </div>

              {/* Quick reply chips */}
              {lastAssistantMessage?.chips?.length ? (
                <div className="flex flex-wrap gap-1.5 border-t border-border/40 px-4 py-2.5">
                  {lastAssistantMessage.chips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="rounded-full border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text-secondary transition hover:border-primary/40 hover:text-text-primary"
                      onClick={() => onSendAgentMessage({ text: chip, questionId: chipQuestionId })}
                      disabled={agentBusy || isStartupPending}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Generate CTA */}
              {canGenerate && !isStartupPending && (
                <div className="border-t border-border/40 px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-accent w-full"
                    onClick={onGenerateFromAgent}
                    disabled={agentBusy}
                  >
                    {agentBusy ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="mr-2 h-4 w-4" />
                    )}
                    Generate
                  </button>
                </div>
              )}

              {/* Text input */}
              <div className="border-t border-border/40 px-4 py-2.5">
                <form
                  className="flex items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleSubmit();
                  }}
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder={
                      isStartupPending
                        ? "Waiting for Studio Agent to finish startup..."
                        : "Tell me what to push, avoid, or change..."
                    }
                    className="input-field flex-1 !py-2 text-sm"
                    disabled={agentBusy || isStartupPending}
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary shrink-0 !py-2"
                    disabled={!input.trim() || agentBusy || isStartupPending}
                  >
                    {agentBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </form>
              </div>
            </>
          )}
        </div>

        {/* ── Sidebar: beat map + generation status ── */}
        <div className="space-y-4">
          {plannedBeats && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Beat map
              </p>
              <div className="space-y-1.5">
                {plannedBeats.map((beat, index) => (
                  <div
                    key={beat.beat_id}
                    className="rounded-lg bg-surface-light/60 px-3 py-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-text-primary">
                        Beat {index + 1}
                      </span>
                      <span className="text-[10px] tabular-nums text-text-muted">
                        {beat.start_sec.toFixed(1)}–{beat.end_sec.toFixed(1)}s
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                      {beat.intent}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
              Status
            </p>
            <p className="text-sm leading-relaxed text-text-secondary">
              {generationStatusMessage ||
                (hasVideo
                  ? "Latest render is ready. Regenerate anytime."
                  : "Lock the concept, then generate.")}
            </p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

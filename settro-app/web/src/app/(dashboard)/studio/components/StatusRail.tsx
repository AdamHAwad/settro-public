"use client";

import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";

type Phase = "source" | "generate" | "publish";

interface StatusRailProps {
  phase: Phase;
  saveStateLabel: string | null;
  error: string | null;
  successMessage: string | null;
  onBackToProjects: () => void;
  onPhaseClick: (phase: Phase) => void;
  quotaLabel: string;
}

const PHASE_META: Record<Phase, { label: string; index: number }> = {
  source: { label: "Source", index: 0 },
  generate: { label: "Generate", index: 1 },
  publish: { label: "Publish", index: 2 },
};

export default function StatusRail({
  phase,
  saveStateLabel,
  error,
  successMessage,
  onBackToProjects,
  onPhaseClick,
  quotaLabel,
}: StatusRailProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4">
        {/* Back */}
        <button
          type="button"
          onClick={onBackToProjects}
          className="group flex items-center gap-1 text-sm font-medium text-text-secondary transition hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          Projects
        </button>

        {/* Divider */}
        <div className="h-4 w-px bg-border" />

        {/* Phase indicators */}
        <nav className="flex items-center gap-1" aria-label="Studio phases">
          {(["source", "generate", "publish"] as Phase[]).map((p, i) => {
            const isActive = p === phase;
            const isBefore = PHASE_META[p].index < PHASE_META[phase].index;
            return (
              <button
                key={p}
                type="button"
                onClick={() => onPhaseClick(p)}
                className={`
                  relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all
                  ${isActive ? "text-text-primary" : ""}
                  ${isBefore ? "text-text-secondary hover:text-text-primary" : ""}
                  ${!isActive && !isBefore ? "text-text-muted hover:text-text-secondary" : ""}
                `}
              >
                <span
                  className={`
                    flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold
                    ${isActive ? "bg-primary text-white" : ""}
                    ${isBefore ? "bg-success/20 text-success" : ""}
                    ${!isActive && !isBefore ? "bg-surface-light text-text-muted" : ""}
                  `}
                >
                  {isBefore ? "✓" : i + 1}
                </span>
                <span className="hidden sm:inline">{PHASE_META[p].label}</span>
                {isActive && (
                  <motion.div
                    layoutId="phase-indicator"
                    className="absolute inset-0 rounded-md border border-primary/25 bg-primary/8"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right side */}
        <div className="ml-auto flex items-center gap-3">
          {saveStateLabel && (
            <span className="text-[11px] text-text-muted">{saveStateLabel}</span>
          )}
          {quotaLabel && (
            <span className="text-[11px] text-text-muted">{quotaLabel}</span>
          )}
        </div>
      </div>

      {/* Error / Success inline */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-2 rounded-lg border border-error/20 bg-error/8 px-3 py-2 text-sm text-error"
        >
          <span className="mt-0.5 text-xs">⚠</span>
          <span>{error}</span>
        </motion.div>
      )}

      {!error && successMessage && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-2 rounded-lg border border-success/20 bg-success/8 px-3 py-2 text-sm text-success"
        >
          <span className="mt-0.5 text-xs">✓</span>
          <span>{successMessage}</span>
        </motion.div>
      )}
    </div>
  );
}

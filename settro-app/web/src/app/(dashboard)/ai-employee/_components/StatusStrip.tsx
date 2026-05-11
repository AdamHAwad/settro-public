"use client";

import { AiEmployeeStatusStrip } from "@/lib/ai-employee/types";
import { ArrowsClockwise, Sparkle } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { Button } from "./ui/Button";

export function StatusStrip({ 
  statusStrip, 
  onRefresh, 
  isRefreshing 
}: { 
  statusStrip: AiEmployeeStatusStrip; 
  onRefresh: () => void;
  isRefreshing: boolean;
}) {
  const isRunning = statusStrip.latest_run_status === "running" || isRefreshing;

  return (
    <div 
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-8 py-5 border-b border-slate-200 dark:border-white/10 bg-slate-50/30 dark:bg-[#0a0a0a]"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex items-start sm:items-center gap-4">
        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 shrink-0">
          <Sparkle weight="fill" className="w-5 h-5" />
        </div>
        
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {isRunning ? "AI is analyzing your restaurant..." : "Your analysis is complete."}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {statusStrip.phase_label}. We checked {statusStrip.analysis_window_label}.
          </p>
        </div>
      </div>

      <div className="flex-shrink-0">
        <Button 
          variant="secondary" 
          onClick={onRefresh} 
          disabled={isRunning}
          className="gap-2"
          aria-label={isRunning ? "Analysis is running" : "Refresh analysis manually"}
        >
          <motion.div
            animate={isRunning ? { rotate: 360 } : { rotate: 0 }}
            transition={isRunning ? { repeat: Infinity, duration: 1, ease: "linear" } : {}}
            style={{ willChange: "transform" }}
            aria-hidden="true"
          >
            <ArrowsClockwise weight="bold" />
          </motion.div>
          Refresh analysis
        </Button>
      </div>
    </div>
  );
}

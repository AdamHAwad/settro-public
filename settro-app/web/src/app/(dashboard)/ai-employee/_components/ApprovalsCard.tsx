"use client";

import { AiEmployeeApprovalItem } from "@/lib/ai-employee/types";

import { Button } from "./ui/Button";
import { Check, X, ShieldCheck } from "@phosphor-icons/react";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

export function ApprovalsCard({ approvals, onRefresh }: { approvals: AiEmployeeApprovalItem[], onRefresh: () => void }) {
  const [processingId, setProcessingId] = useState<string | null>(null);

  const handleDecision = async (id: string, decision: "approve" | "reject") => {
    setProcessingId(id);
    try {
      await fetch(`/api/ai-employee/approvals/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ decision })
      });
      onRefresh();
    } finally {
      setProcessingId(null);
    }
  };

  if (!approvals || approvals.length === 0) {
    return (
      <div data-testid="ai-employee-approvals-card" className="border-b border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]">
        <div className="px-8 py-5">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Nothing needs approval right now
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            The AI is only surfacing recommendation-only actions at the moment.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="ai-employee-approvals-card" className="bg-amber-50/40 dark:bg-amber-900/10">
      <div className="px-8 py-6 border-b border-amber-200/50 dark:border-amber-900/30 flex items-center gap-3">
        <ShieldCheck className="w-6 h-6 text-amber-600" weight="fill" />
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-amber-900 dark:text-amber-100">
            Review these items before they run
          </h2>
          <p className="text-sm text-amber-800/80 dark:text-amber-200/60 mt-0.5">
            The AI has prepared these actions but needs your explicit permission to proceed.
          </p>
        </div>
      </div>
      <ul className="flex flex-col">
        <AnimatePresence mode="popLayout">
          {approvals.map(app => (
            <motion.li 
              key={app.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -10 }}
              className="p-8 border-b border-amber-100 dark:border-amber-900/30 last:border-b-0 space-y-4"
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-amber-100">{app.title}</h3>
                <p className="text-sm text-slate-600 dark:text-amber-200/80 leading-relaxed mt-1 max-w-[65ch]">{app.summary}</p>
              </div>
              
              <div className="flex flex-wrap gap-2 text-xs font-mono text-amber-700 dark:text-amber-400 bg-amber-100/50 dark:bg-amber-900/40 px-3 py-2 rounded-lg inline-flex">
                Required channels: {app.requested_channels?.join(", ") || "None"}
              </div>

              <div className="flex gap-3 pt-2">
                <Button 
                  onClick={() => handleDecision(app.id, "approve")}
                  disabled={processingId === app.id}
                  className="bg-amber-600 dark:bg-amber-500 hover:bg-amber-700 dark:hover:bg-amber-400 text-white dark:text-slate-900 gap-2 focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-2"
                  aria-label={`Approve ${app.title}`}
                >
                  <Check weight="bold" aria-hidden="true" /> Approve
                </Button>
                <Button 
                  variant="ghost" 
                  onClick={() => handleDecision(app.id, "reject")}
                  disabled={processingId === app.id}
                  className="gap-2 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-2"
                  aria-label={`Reject ${app.title}`}
                >
                  <X weight="bold" aria-hidden="true" /> Reject
                </Button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

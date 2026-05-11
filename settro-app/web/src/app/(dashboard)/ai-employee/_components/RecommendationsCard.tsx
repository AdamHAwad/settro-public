"use client";

import { AiEmployeeRecommendationItem } from "@/lib/ai-employee/types";

import { Button } from "./ui/Button";
import { AnimatePresence, motion } from "framer-motion";
import { Lightbulb, CaretDown, CaretUp, ChartLineUp } from "@phosphor-icons/react";
import { useState } from "react";

function RecommendationItem({ 
  rec, 
  onRefresh 
}: { 
  rec: AiEmployeeRecommendationItem; 
  onRefresh: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [dismissing, setDismissing] = useState(false);

  const handleDismiss = async () => {
    setDismissing(true);
    try {
      await fetch(`/api/ai-employee/recommendations/${rec.id}/dismiss`, {
        method: "POST",
        credentials: "include"
      });
      onRefresh();
    } finally {
      // Don't reset dismissing here, let the item animate out
    }
  };

  const handleAskWhy = () => {
    setExpanded(true);
  };

  return (
    <motion.li 
      layout="position"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, height: 0 }}
      className="px-8 py-6 border-b border-slate-200 dark:border-white/10 last:border-b-0 space-y-3 group hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors focus-within:bg-slate-50 dark:focus-within:bg-white/5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">{rec.title}</h3>
          <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed mt-1 pr-6">{rec.reason}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 mt-4">
        <Button 
          variant="soft" 
          size="sm" 
          onClick={() => setExpanded(!expanded)} 
          className="gap-2 focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-2"
          aria-expanded={expanded}
          aria-controls={`evidence-${rec.id}`}
        >
          {expanded ? <CaretUp weight="bold" aria-hidden="true" /> : <CaretDown weight="bold" aria-hidden="true" />}
          View evidence
        </Button>
        <Button variant="ghost" size="sm" onClick={handleAskWhy} className="gap-2 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-2">
          Ask why
        </Button>
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={handleDismiss} 
          disabled={dismissing} 
          className="gap-2 text-slate-700 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-2"
        >
          Not now
        </Button>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div id={`evidence-${rec.id}`} className="pt-4 mt-4 border-t border-slate-200 dark:border-white/10">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Why this matters
              </h4>
              <div className="flex flex-col gap-3">
                {rec.evidence?.map((ev, i) => (
                  <div key={i} className="bg-slate-50 dark:bg-white/5 rounded-lg p-4 border border-slate-200 dark:border-white/10">
                    <div className="text-base text-slate-800 dark:text-slate-200 font-medium">
                      {ev.metric}: {ev.value}
                    </div>
                    <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">Source: {ev.source_label}</div>
                  </div>
                ))}
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 mt-4 pt-4 border-t border-slate-200 dark:border-white/10">
                {rec.why_prompt}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

export function RecommendationsCard({ recommendations, onRefresh }: { recommendations: AiEmployeeRecommendationItem[], onRefresh: () => void }) {
  if (!recommendations || recommendations.length === 0) return null;

  return (
    <div data-testid="ai-employee-recommendations-card" className="flex flex-col w-full bg-white dark:bg-transparent">
      <div className="px-8 py-5 border-b border-slate-200 dark:border-white/10 flex items-center gap-3 bg-slate-50/50 dark:bg-transparent">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Priority Queue</h2>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">Actions we recommend based on latest performance data</p>
        </div>
      </div>
      <ul className="flex flex-col">
        <AnimatePresence mode="popLayout">
          {recommendations.filter(r => r.status !== "dismissed").map(rec => (
            <RecommendationItem key={rec.id} rec={rec} onRefresh={onRefresh} />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

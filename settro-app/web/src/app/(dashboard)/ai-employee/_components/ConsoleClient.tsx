"use client";

import { useEffect, useState } from "react";
import { LayoutGroup } from "framer-motion";
import { AiEmployeeConsolePayload } from "@/lib/ai-employee/types";
import { StatusStrip } from "./StatusStrip";
import { ApprovalsCard } from "./ApprovalsCard";
import { RecommendationsCard } from "./RecommendationsCard";
import { HistoryCard } from "./HistoryCard";
import { ChatPanel } from "./ChatPanel";

export default function ConsoleClient() {
  const [payload, setPayload] = useState<AiEmployeeConsolePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchConsoleData = async () => {
    try {
      const res = await fetch("/api/ai-employee/console", {
        cache: "no-store",
        credentials: "include",
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`[${res.status}] ${res.statusText} - ${text.substring(0, 100)}`);
      }
      const data = await res.json();
      setPayload(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchConsoleData();
    // Poll for updates while we wait for user actions to complete elsewhere
    const interval = setInterval(() => {
      fetchConsoleData();
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetch("/api/ai-employee/runs", { method: "POST", credentials: "include" });
      await fetchConsoleData();
    } catch (e) {
      setIsRefreshing(false);
    }
  };

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-red-500">
        Error loading AI Employee data: {error}
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-pulse flex items-center gap-3 text-slate-400">
          <span className="h-4 w-4 rounded-full bg-slate-200" />
          Loading Console...
        </div>
      </div>
    );
  }

  return (
    <LayoutGroup>
      <div 
        data-testid="ai-employee-page"
        className="flex h-[calc(100vh-80px)] overflow-hidden -mx-6 -my-6 bg-white dark:bg-[#0a0a0a] text-slate-900 dark:text-slate-50 transition-colors duration-200"
      >
        <h1 className="sr-only">AI Employee Console</h1>
        
        {/* Main Column - Feed Workflow */}
        <main className="flex-1 flex flex-col min-w-0 bg-white dark:bg-transparent" aria-label="Priority Workflow">
          <header className="shrink-0">
            <StatusStrip 
              statusStrip={payload.status_strip} 
              onRefresh={handleManualRefresh} 
              isRefreshing={isRefreshing}
            />
          </header>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
            <ApprovalsCard
              approvals={payload.pending_approvals}
              onRefresh={fetchConsoleData}
            />
            <RecommendationsCard 
              recommendations={payload.recommendations} 
              onRefresh={fetchConsoleData}
            />
          </div>
        </main>

        {/* Right Column - Context HUD */}
        <aside className="w-[420px] shrink-0 flex flex-col bg-slate-50 dark:bg-[#0f0f0f] border-l border-slate-200 dark:border-white/10" aria-label="Context & Signals">
          <ChatPanel bootstrap={payload.chat_bootstrap} onRefresh={fetchConsoleData} />
          <HistoryCard history={payload.action_history} />
        </aside>
      </div>
    </LayoutGroup>
  );
}

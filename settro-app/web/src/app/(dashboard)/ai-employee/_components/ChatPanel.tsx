"use client";

import { AiEmployeeChatBootstrap } from "@/lib/ai-employee/types";
import { PaperPlaneRight, Sparkle } from "@phosphor-icons/react";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

export function ChatPanel({ bootstrap, onRefresh }: { bootstrap?: AiEmployeeChatBootstrap, onRefresh: () => void }) {
  const [messages, setMessages] = useState<{ role: "assistant" | "user", content: string, request_id?: string }[]>(
    bootstrap?.intro ? [{ role: "assistant", content: bootstrap.intro }] : []
  );
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;
    const msg = text;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: msg }]);
    setSending(true);

    try {
      const res = await fetch("/api/ai-employee/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ message: msg })
      });
      const data = await res.json();
      setMessages(prev => [...prev, { role: "assistant", content: data.reply || "Done.", request_id: data.request_id }]);
      if (data.created_run) {
        onRefresh();
      }
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: "Sorry, I encountered an error." }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label="AI Chat" data-testid="ai-employee-chat-panel" className="flex flex-col flex-1 min-h-0 relative bg-slate-50 dark:bg-[#0f0f0f]">
      {/* Compact header row */}
      <div className="px-4 py-3 flex items-center gap-2.5 shrink-0">
        <div className="w-7 h-7 rounded-full bg-slate-900 dark:bg-slate-100 flex items-center justify-center text-white dark:text-slate-900 shrink-0">
          <Sparkle weight="fill" className="w-3.5 h-3.5" />
        </div>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tracking-tight">AI Employee</h2>
          <span className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none" />
            Online
          </span>
        </div>
      </div>

      {/* Messages area — always visible, fills available space */}
      <div
        className="flex-1 overflow-y-auto px-4 py-3 space-y-3 flex flex-col custom-scrollbar min-h-0"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-atomic="false"
      >
        <AnimatePresence initial={false}>
          {messages.map((msg, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={`max-w-[90%] ${msg.role === "assistant" ? "self-start" : "self-end"}`}
            >
              <div className={`px-3 py-2 rounded-xl text-xs leading-relaxed ${
                msg.role === "assistant" 
                  ? "bg-white dark:bg-slate-800 border border-slate-200/50 dark:border-white/10 text-slate-700 dark:text-slate-300 rounded-tl-sm" 
                  : "bg-slate-900 dark:bg-emerald-600 text-white rounded-tr-sm"
              }`}>
                {msg.content}
              </div>
            </motion.div>
          ))}
          {sending && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="self-start">
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/50 dark:border-white/10 rounded-tl-sm flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-500 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-500 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Compact input area */}
      <div className="px-4 pb-3 pt-1 shrink-0">
        {/* Inline suggestion chips — single row, compact */}
        {bootstrap?.suggestions && messages.length <= 1 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {bootstrap.suggestions.map((s, i) => (
              <button 
                key={i}
                onClick={() => handleSend(s)}
                className="text-[11px] py-1 px-2.5 rounded-full border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-1 focus-visible:outline-none"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <form 
          className="relative flex items-center"
          onSubmit={e => {
            e.preventDefault();
            handleSend(input);
          }}
        >
          <label htmlFor="ai-chat-input" className="sr-only">Ask a question</label>
          <input 
            id="ai-chat-input"
            type="text" 
            placeholder="Ask a question or steer the plan..."
            className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 rounded-full pl-4 pr-10 py-2 text-xs dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-100 transition-shadow"
            value={input}
            onChange={e => setInput(e.target.value)}
            disabled={sending}
          />
          <button 
            type="submit"
            disabled={!input.trim() || sending}
            aria-label="Send message"
            className="absolute right-1.5 p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors"
          >
            <PaperPlaneRight weight="fill" className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </section>
  );
}

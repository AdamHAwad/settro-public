"use client";

import { useState, useEffect } from "react";
import {
  CheckCircle,
  Circle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Instagram,
  Sparkles,
} from "lucide-react";

interface OnboardingChecklistProps {
  facebookConnected: boolean;
  instagramConnected: boolean;
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

const MINIMIZED_KEY = "settro_onboarding_checklist_minimized";

export function OnboardingChecklist({
  facebookConnected,
  instagramConnected,
}: OnboardingChecklistProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [connectingFacebook, setConnectingFacebook] = useState(false);
  const [connectingInstagram, setConnectingInstagram] = useState(false);

  // Restore minimized state from localStorage on mount
  useEffect(() => {
    const minimized = localStorage.getItem(MINIMIZED_KEY);
    if (minimized === "true") {
      setIsOpen(false);
    }
    setHydrated(true);
  }, []);

  // If both are connected, nothing to show
  const allConnected = facebookConnected && instagramConnected;
  if (allConnected || !hydrated) return null;

  const completedCount = [facebookConnected, instagramConnected].filter(Boolean).length;
  const totalCount = 2;

  const handleMinimize = () => {
    localStorage.setItem(MINIMIZED_KEY, "true");
    setIsOpen(false);
  };

  const handleExpand = () => {
    localStorage.removeItem(MINIMIZED_KEY);
    setIsOpen(true);
  };

  const handleConnectFacebook = async () => {
    setConnectingFacebook(true);
    try {
      const response = await fetch("/api/social/facebook/connect", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error) {
      console.error("Error connecting Facebook:", error);
    } finally {
      setConnectingFacebook(false);
    }
  };

  const handleConnectInstagram = async () => {
    setConnectingInstagram(true);
    try {
      const response = await fetch("/api/social/instagram/connect", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error) {
      console.error("Error connecting Instagram:", error);
    } finally {
      setConnectingInstagram(false);
    }
  };

  // Collapsed pill
  if (!isOpen) {
    return (
      <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-4 duration-300">
        <button
          onClick={handleExpand}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white rounded-full shadow-lg hover:bg-primary/90 transition-colors"
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-sm font-medium">
            Finish Setup ({completedCount}/{totalCount})
          </span>
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Expanded checklist
  return (
    <div className="fixed bottom-6 right-6 z-50 w-80 animate-in slide-in-from-bottom-4 duration-300">
      <div className="glass rounded-xl shadow-elevation-3 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border bg-surface-light">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            <h3 className="font-semibold text-sm text-text-primary">
              Finish Setup
            </h3>
          </div>
          <button
            onClick={handleMinimize}
            className="p-1 text-text-muted hover:text-text-primary rounded transition-colors"
            title="Minimize"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        {/* Progress bar */}
        <div className="px-4 pt-3 pb-1">
          <div className="flex items-center justify-between text-xs text-text-muted mb-1.5">
            <span>{completedCount} of {totalCount} complete</span>
            <span>{Math.round((completedCount / totalCount) * 100)}%</span>
          </div>
          <div className="w-full h-1.5 bg-border rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${(completedCount / totalCount) * 100}%` }}
            />
          </div>
        </div>

        {/* Checklist items */}
        <div className="p-3 space-y-1">
          {/* Facebook */}
          <div
            className={`flex items-center gap-3 p-2.5 rounded-lg transition-colors ${
              facebookConnected
                ? "opacity-60"
                : "hover:bg-surface-light cursor-pointer"
            }`}
            onClick={!facebookConnected && !connectingFacebook ? handleConnectFacebook : undefined}
            role={!facebookConnected ? "button" : undefined}
            tabIndex={!facebookConnected ? 0 : undefined}
          >
            {facebookConnected ? (
              <CheckCircle className="w-5 h-5 text-success flex-shrink-0" />
            ) : (
              <Circle className="w-5 h-5 text-text-muted flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-medium ${facebookConnected ? "text-text-muted line-through" : "text-text-primary"}`}>
                Connect Facebook Page
              </p>
              <p className="text-xs text-text-muted">
                {facebookConnected ? "Connected" : "Enable automated DM replies"}
              </p>
            </div>
            {!facebookConnected && (
              connectingFacebook ? (
                <Loader2 className="w-4 h-4 text-text-muted animate-spin flex-shrink-0" />
              ) : (
                <FacebookIcon className="w-4 h-4 text-[#1877F2] flex-shrink-0" />
              )
            )}
          </div>

          {/* Instagram */}
          <div
            className={`flex items-center gap-3 p-2.5 rounded-lg transition-colors ${
              instagramConnected
                ? "opacity-60"
                : "hover:bg-surface-light cursor-pointer"
            }`}
            onClick={!instagramConnected && !connectingInstagram ? handleConnectInstagram : undefined}
            role={!instagramConnected ? "button" : undefined}
            tabIndex={!instagramConnected ? 0 : undefined}
          >
            {instagramConnected ? (
              <CheckCircle className="w-5 h-5 text-success flex-shrink-0" />
            ) : (
              <Circle className="w-5 h-5 text-text-muted flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-medium ${instagramConnected ? "text-text-muted line-through" : "text-text-primary"}`}>
                Connect Instagram Business
              </p>
              <p className="text-xs text-text-muted">
                {instagramConnected ? "Connected" : "Respond to Instagram DMs"}
              </p>
            </div>
            {!instagramConnected && (
              connectingInstagram ? (
                <Loader2 className="w-4 h-4 text-text-muted animate-spin flex-shrink-0" />
              ) : (
                <Instagram className="w-4 h-4 text-[#E4405F] flex-shrink-0" />
              )
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

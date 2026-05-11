"use client";

import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeToggle } from "./ThemeToggle";

const LazyCommandPalette = dynamic(
  () => import("./CommandPalette").then((mod) => mod.CommandPalette),
  { ssr: false, loading: () => null }
);

const pageNames: Record<string, string> = {
  "/dashboard": "Overview",
  "/ai-employee": "AI Employee",
  "/demo": "Demo",
  "/conversations": "Conversations",
  "/phone": "Phone",
  "/campaigns": "Campaigns",
  "/studio": "Studio",
  "/menu": "Menu",
  "/referrals": "Referrals",
  "/settings": "Settings",
  "/customers": "Customers",
};

interface TopBarProps {
  showAiEmployeeNav: boolean;
}

export function TopBar({ showAiEmployeeNav }: TopBarProps) {
  const pathname = usePathname();
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setCommandOpen((current) => !current);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const pageName = pageNames[pathname] || "Dashboard";

  return (
    <>
      <div className="sticky top-0 z-10 flex items-center justify-between h-16 shrink-0 px-6 border-b border-border bg-background/80 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="text-sm font-display font-semibold text-text-primary">{pageName}</span>
        </div>

        <div className="flex items-center gap-2">
        <ThemeToggle />
        <button
          onClick={() => setCommandOpen(true)}
          className="flex items-center gap-2 h-8 px-3 text-xs text-text-muted bg-surface border border-border rounded-lg hover:bg-surface-light hover:text-text-secondary transition-colors"
        >
          <Search className="w-3.5 h-3.5" />
          <span>Search...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-display font-semibold tracking-wide text-text-muted bg-background border border-border rounded">
            <span className="text-xs">⌘</span>K
          </kbd>
        </button>
        </div>
      </div>

      {commandOpen ? (
        <LazyCommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          showAiEmployeeNav={showAiEmployeeNav}
        />
      ) : null}
    </>
  );
}

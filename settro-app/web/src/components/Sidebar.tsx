"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as Sentry from "@sentry/nextjs";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/contexts/SidebarContext";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Bot,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Settings,
  LogOut,
  Gift,
  Megaphone,
  UtensilsCrossed,
  Lock,
  Phone,
  Clapperboard,
  ChevronsLeft,
  ChevronsRight,
  ChevronRight,
  Users,
} from "lucide-react";
import { hasPhoneFeatures, isFastTabsEnabled } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";

const basePrimaryNav = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { name: "AI Employee", href: "/ai-employee", icon: Bot },
  { name: "Conversations", href: "/conversations", icon: MessageSquare },
  { name: "Phone", href: "/phone", icon: Phone },
  { name: "Campaigns", href: "/campaigns", icon: Megaphone },
  { name: "Studio", href: "/studio", icon: Clapperboard },
  { name: "Menu", href: "/menu", icon: UtensilsCrossed },
  { name: "Customers", href: "/customers", icon: Users },
];

const secondaryNav = [
  { name: "Referrals", href: "/referrals", icon: Gift },
  { name: "Settings", href: "/settings", icon: Settings },
];

const HOVER_PREFETCH_DELAY_MS = 90;
const SESSION_WARM_ROUTE_LIMIT = 3;
const BACKGROUND_WARMUP_PRIORITY = [
  "/dashboard",
  "/ai-employee",
  "/demo",
  "/conversations",
  "/campaigns",
  "/customers",
  "/settings",
  "/menu",
  "/referrals",
  "/phone",
  "/studio",
] as const;

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

function isLockedByPlan(href: string, subscriptionPlan: string) {
  if (href === "/phone") {
    return !hasPhoneFeatures(subscriptionPlan);
  }
  return false;
}

interface SidebarProps {
  restaurantName: string;
  subscriptionPlan: string;
  showDemoNav: boolean;
  showAiEmployeeNav: boolean;
}

export function Sidebar({
  restaurantName,
  subscriptionPlan,
  showDemoNav,
  showAiEmployeeNav,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isCollapsed, toggle } = useSidebar();
  const fastTabsEnabled = isFastTabsEnabled();
  const hoverPrefetchTimeoutRef = useRef<number | null>(null);
  const prefetchedRoutesRef = useRef<Set<string>>(new Set());
  const warmedRoutesRef = useRef<Set<string>>(new Set());
  const tabSwitchStartRef = useRef<number | null>(null);

  const primaryNav = useMemo(() => {
    const items = showAiEmployeeNav
      ? [...basePrimaryNav]
      : basePrimaryNav.filter((item) => item.href !== "/ai-employee");
    if (showDemoNav) {
      items.splice(showAiEmployeeNav ? 3 : 2, 0, {
        name: "Demo",
        href: "/demo",
        icon: MessageCircle,
      });
    }
    return items;
  }, [showAiEmployeeNav, showDemoNav]);
  const allNavigation = useMemo(
    () => [...primaryNav, ...secondaryNav],
    [primaryNav]
  );

  const clearHoverPrefetchTimeout = useCallback(() => {
    if (hoverPrefetchTimeoutRef.current === null) {
      return;
    }
    window.clearTimeout(hoverPrefetchTimeoutRef.current);
    hoverPrefetchTimeoutRef.current = null;
  }, []);

  const prefetchRoute = useCallback((href: string) => {
    if (prefetchedRoutesRef.current.has(href)) {
      return;
    }
    router.prefetch(href);
    prefetchedRoutesRef.current.add(href);
  }, [router]);

  const warmPrefetchRoute = useCallback((href: string) => {
    const runPrefetch = () => {
      const prefetchOptions = {
        kind: "auto",
        onInvalidate: () => {
          prefetchedRoutesRef.current.delete(href);
          if (typeof document !== "undefined" && document.visibilityState === "visible") {
            window.setTimeout(runPrefetch, 160);
          }
        },
      } as Parameters<typeof router.prefetch>[1];
      router.prefetch(href, prefetchOptions);
      prefetchedRoutesRef.current.add(href);
      warmedRoutesRef.current.add(href);
    };
    runPrefetch();
  }, [router]);

  const beginTabSwitchMeasurement = useCallback(() => {
    if (!fastTabsEnabled) return;
    tabSwitchStartRef.current = performance.now();
  }, [fastTabsEnabled]);

  const scheduleHoverPrefetch = useCallback((href: string) => {
    clearHoverPrefetchTimeout();
    hoverPrefetchTimeoutRef.current = window.setTimeout(() => {
      prefetchRoute(href);
      hoverPrefetchTimeoutRef.current = null;
    }, HOVER_PREFETCH_DELAY_MS);
  }, [clearHoverPrefetchTimeout, prefetchRoute]);

  const unlockedRoutes = useMemo(() => {
    return allNavigation
      .filter((item) => !isLockedByPlan(item.href, subscriptionPlan))
      .map((item) => item.href);
  }, [subscriptionPlan, allNavigation]);

  useEffect(() => {
    return () => {
      clearHoverPrefetchTimeout();
    };
  }, [clearHoverPrefetchTimeout]);

  useEffect(() => {
    if (!fastTabsEnabled) {
      return;
    }

    const connection = (
      navigator as Navigator & { connection?: NetworkInformationLike }
    ).connection;
    const isConstrainedNetwork =
      connection?.saveData === true ||
      connection?.effectiveType === "2g" ||
      connection?.effectiveType === "slow-2g";

    if (isConstrainedNetwork) {
      return;
    }

    const availableWarmSlots = SESSION_WARM_ROUTE_LIMIT - warmedRoutesRef.current.size;
    if (availableWarmSlots <= 0) {
      return;
    }

    const unlockedRouteSet = new Set(unlockedRoutes);
    const warmCandidates = BACKGROUND_WARMUP_PRIORITY
      .filter((href) => href !== pathname)
      .filter((href) => unlockedRouteSet.has(href))
      .filter((href) => !warmedRoutesRef.current.has(href))
      .slice(0, availableWarmSlots);

    if (warmCandidates.length === 0) {
      return;
    }

    let cancelled = false;
    const scheduledTimers: number[] = [];

    const runWarmPrefetch = () => {
      warmCandidates.forEach((href, index) => {
        const timerId = window.setTimeout(() => {
          if (!cancelled) {
            warmPrefetchRoute(href);
          }
        }, index * 220);
        scheduledTimers.push(timerId);
      });
    };

    const fallbackId = window.setTimeout(runWarmPrefetch, 700);
    let idleId: number | null = null;

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(() => {
        window.clearTimeout(fallbackId);
        runWarmPrefetch();
      }, { timeout: 1_000 });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackId);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      scheduledTimers.forEach((timerId) => window.clearTimeout(timerId));
    };
  }, [fastTabsEnabled, pathname, unlockedRoutes, warmPrefetchRoute]);

  useEffect(() => {
    if (!fastTabsEnabled || tabSwitchStartRef.current === null) {
      return;
    }

    const durationMs = Math.max(0, performance.now() - tabSwitchStartRef.current);
    tabSwitchStartRef.current = null;

    try {
      const sentryWithMetrics = Sentry as typeof Sentry & {
        metrics?: {
          distribution?: (
            name: string,
            value: number,
            unit?: string,
            tags?: Record<string, string>
          ) => void;
        };
      };
      sentryWithMetrics.metrics?.distribution?.(
        "dashboard.tab_switch_ms",
        durationMs,
        "millisecond",
        { pathname }
      );
    } catch {
      // Best effort only. Continue even if metrics API is unavailable.
    }

    Sentry.addBreadcrumb({
      category: "performance",
      level: "info",
      message: "dashboard.tab_switch_ms",
      data: {
        duration_ms: Math.round(durationMs),
        pathname,
      },
    });
  }, [fastTabsEnabled, pathname]);

  const handleSignOut = async () => {
    window.location.href = "/auth/logout";
  };

  const renderNavItem = (item: typeof primaryNav[0]) => {
    const isActive =
      pathname === item.href ||
      (item.href !== "/dashboard" && pathname.startsWith(item.href));
    const isLocked = isLockedByPlan(item.href, subscriptionPlan);

    const link = (
      <Link
        key={item.name}
        href={item.href}
        prefetch={fastTabsEnabled ? undefined : false}
        onMouseEnter={() => {
          if (!isLocked) scheduleHoverPrefetch(item.href);
        }}
        onMouseLeave={clearHoverPrefetchTimeout}
        onFocus={() => {
          if (!isLocked) prefetchRoute(item.href);
        }}
        onPointerDown={() => {
          if (!isLocked) {
            beginTabSwitchMeasurement();
            prefetchRoute(item.href);
          }
        }}
        onClick={() => {
          if (!isLocked) {
            beginTabSwitchMeasurement();
          }
        }}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-display font-medium transition-all duration-150 relative group",
          isActive
            ? "bg-surface-active text-text-primary border-l-2 border-primary ml-0 pl-[10px]"
            : "text-text-secondary hover:text-text-primary hover:bg-surface-hover hover:translate-x-[2px] border-l-2 border-transparent ml-0 pl-[10px]",
          isCollapsed && "justify-center px-0 pl-0 border-l-0 ml-0"
        )}
      >
        <item.icon className={cn("w-[18px] h-[18px] shrink-0", isCollapsed && "mx-auto")} />
        {!isCollapsed && (
          <>
            <span className="flex-1 truncate">{item.name}</span>
            {isLocked && (
              <span className="bg-primary/20 text-primary text-xs px-1.5 py-0.5 rounded-full flex items-center gap-1">
                <Lock className="w-3 h-3" />
              </span>
            )}
          </>
        )}
      </Link>
    );

    if (isCollapsed) {
      return (
        <Tooltip key={item.name} delayDuration={0}>
          <TooltipTrigger asChild>{link}</TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            <p>{item.name}</p>
          </TooltipContent>
        </Tooltip>
      );
    }

    return link;
  };

  return (
    <TooltipProvider>
      <div
        className={cn(
          "flex flex-col h-full bg-surface border-r border-border transition-all duration-200 ease-out shrink-0",
          isCollapsed ? "w-16" : "w-60"
        )}
      >
        {/* Logo */}
        <div className={cn("border-b border-border", isCollapsed ? "p-3" : "px-5 py-4")}>
          <Link href="/dashboard" className={cn("flex items-center gap-2.5", isCollapsed && "justify-center")}>
            <div className="glass rounded-lg p-1.5">
              <Image
                src="/final-logo-white.svg"
                alt="Settro"
                width={24}
                height={24}
                className="w-6 h-6 dark:brightness-100 brightness-0"
              />
            </div>
            {!isCollapsed && (
              <span className="text-lg font-display font-bold text-text-primary">Settro</span>
            )}
          </Link>
        </div>

        {/* Restaurant name */}
        {!isCollapsed && (
          <div className="px-5 py-3 border-b border-border">
            <div className="flex items-center justify-between bg-surface-hover rounded-lg px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11px] text-text-muted uppercase tracking-wider">Restaurant</p>
                <p className="text-sm font-medium text-text-primary truncate">{restaurantName}</p>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-text-muted shrink-0" />
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className={cn("flex-1 space-y-0.5 overflow-y-auto", isCollapsed ? "p-2" : "p-3")}>
          {primaryNav.map(renderNavItem)}

          <div className={cn("py-2", isCollapsed ? "px-1" : "px-3")}>
            <Separator className="bg-border" />
          </div>

          {secondaryNav.map(renderNavItem)}
        </nav>

        {/* Collapse toggle + Sign out */}
        <div className="border-t border-border p-3 space-y-1">
          {isCollapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  onClick={handleSignOut}
                  className="flex items-center justify-center w-full py-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors"
                >
                  <LogOut className="w-[18px] h-[18px]" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={8}>
                <p>Sign out</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <button
              onClick={handleSignOut}
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors w-full"
            >
              <LogOut className="w-[18px] h-[18px]" />
              Sign out
            </button>
          )}

          <button
            onClick={toggle}
            className={cn(
              "flex items-center gap-3 rounded-lg text-sm text-text-muted hover:text-text-secondary transition-colors w-full",
              isCollapsed ? "justify-center py-2" : "px-3 py-2"
            )}
          >
            {isCollapsed ? (
              <ChevronsRight className="w-[18px] h-[18px]" />
            ) : (
              <>
                <ChevronsLeft className="w-[18px] h-[18px]" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </div>
    </TooltipProvider>
  );
}

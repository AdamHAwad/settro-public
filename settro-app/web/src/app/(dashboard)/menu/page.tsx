"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search, Loader2, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { dashboardQueryKeys } from "@/lib/dashboard/queryKeys";
import { fetchJson, getFetchErrorMessage } from "@/lib/dashboard/fetchers";
import type {
  MenuAvailabilityItem,
  MenuAvailabilityResponse,
} from "@/lib/dashboard/types";

const EMPTY_MENU_ITEMS: MenuAvailabilityItem[] = [];

function sleep(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export default function MenuPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [syncMessage, setSyncMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pollingSync, setPollingSync] = useState(false);

  const menuQuery = useQuery({
    queryKey: dashboardQueryKeys.menu,
    queryFn: () => fetchJson<MenuAvailabilityResponse>("/api/menu/availability"),
    placeholderData: (previous) => previous,
  });

  const syncMenuMutation = useMutation({
    mutationFn: (restaurantId: string) =>
      fetchJson<{ status: string; message?: string }>("/api/menu/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId }),
      }),
  });

  const menuData = menuQuery.data;
  const menuItems = menuData?.items ?? EMPTY_MENU_ITEMS;
  const lastSynced = menuData?.last_synced_at || null;
  const posLabel = menuData?.pos_label || "POS";
  const restaurantId = menuData?.restaurant_id || null;
  const syncingMenu = syncMenuMutation.isPending || pollingSync;

  const handleSyncMenu = async () => {
    if (!restaurantId) {
      setSyncMessage({ type: "error", text: "No restaurant found for menu sync." });
      return;
    }

    setSyncMessage(null);
    const previousLastSynced = lastSynced;

    try {
      await syncMenuMutation.mutateAsync(restaurantId);
      setSyncMessage({
        type: "success",
        text: "Menu sync started. This may take a minute.",
      });

      setPollingSync(true);
      for (let attempt = 1; attempt <= 20; attempt += 1) {
        await sleep(2_500);
        const refreshed = await menuQuery.refetch();
        const nextLastSynced = refreshed.data?.last_synced_at || null;

        if (nextLastSynced && nextLastSynced !== previousLastSynced) {
          setSyncMessage({ type: "success", text: "Menu sync completed." });
          return;
        }
      }
    } catch (error) {
      setSyncMessage({
        type: "error",
        text: getFetchErrorMessage(error, "Failed to sync menu"),
      });
    } finally {
      setPollingSync(false);
    }
  };

  const filteredItems = useMemo(
    () =>
      menuItems.filter(
        (item) =>
          item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.category.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    [menuItems, searchQuery]
  );

  const availableItems = filteredItems.filter((i) => i.effective_is_available);
  const unavailableItems = filteredItems.filter((i) => !i.effective_is_available);

  const availableCount = menuItems.filter((i) => i.effective_is_available).length;
  const unavailableCount = menuItems.filter((i) => !i.effective_is_available).length;

  if (menuQuery.isPending && !menuData) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (menuQuery.isError && !menuData) {
    return (
      <div className="card border border-red-400/40 bg-red-500/10">
        <p className="text-sm text-red-200">
          {getFetchErrorMessage(menuQuery.error, "Failed to load menu availability")}
        </p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          onClick={() => {
            void menuQuery.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (menuItems.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="heading-1">Menu</h1>
            <p className="text-text-secondary mt-1">
              Item availability is managed in your {posLabel} dashboard. Sync to pull the latest changes into Settro.
            </p>
            {syncMessage && (
              <p
                className={cn(
                  "text-sm mt-2",
                  syncMessage.type === "success" ? "text-success" : "text-error"
                )}
              >
                {syncMessage.text}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={() => {
                void handleSyncMenu();
              }}
              disabled={syncingMenu || !restaurantId}
              className="btn btn-secondary inline-flex items-center gap-2"
              title={
                restaurantId
                  ? `Sync menu from ${posLabel}`
                  : "No restaurant found for menu sync."
              }
            >
              {syncingMenu ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                "Sync"
              )}
            </button>
            <span className="text-xs text-text-muted">
              {lastSynced
                ? `Last synced: ${new Date(lastSynced).toLocaleString()}`
                : "Not synced yet"}
            </span>
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-border p-12 text-center">
          <UtensilsCrossed className="w-12 h-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-text-primary font-medium mb-2">No Menu Items Found</h3>
          <p className="text-text-muted text-sm max-w-md mx-auto">
            Your menu hasn&apos;t been synced yet. Menu items will appear here once
            your online ordering menu has been scraped.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="heading-1">Menu</h1>
          <p className="text-text-secondary mt-1">
            To mark items out of stock, update them in your {posLabel} dashboard. Then sync (or wait for webhooks) to update Settro.
          </p>
          {syncMessage && (
            <p className={cn("text-sm mt-2", syncMessage.type === "success" ? "text-success" : "text-error")}>
              {syncMessage.text}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-sm text-text-muted">
              <span className="text-green-400 font-medium">{availableCount}</span> available
            </p>
            <p className="text-sm text-text-muted">
              <span className="text-red-400 font-medium">{unavailableCount}</span> unavailable
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={() => {
                void handleSyncMenu();
              }}
              disabled={syncingMenu}
              className="btn btn-secondary inline-flex items-center gap-2"
              title={`Sync menu from ${posLabel}`}
            >
              {syncingMenu ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                "Sync"
              )}
            </button>
            <span className="text-xs text-text-muted">
              {lastSynced ? `Last synced: ${new Date(lastSynced).toLocaleString()}` : "Not synced yet"}
            </span>
          </div>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input
          type="text"
          placeholder="Search items or categories..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="input-field w-full pl-10"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MenuColumn
          title="Available"
          titleColor="text-green-400"
          count={availableItems.length}
          items={availableItems}
          emptyMessage="No available items match your search"
        />

        <MenuColumn
          title={`Out of stock on ${posLabel}`}
          titleColor="text-amber-300"
          count={unavailableItems.length}
          items={unavailableItems}
          showReason
          emptyMessage="No out-of-stock items match your search"
        />
      </div>
    </div>
  );
}

interface MenuColumnProps {
  title: string;
  titleColor: string;
  count: number;
  items: MenuAvailabilityItem[];
  showReason?: boolean;
  emptyMessage: string;
}

function MenuColumn({
  title,
  titleColor,
  count,
  items,
  showReason,
  emptyMessage,
}: MenuColumnProps) {
  const itemsByCategory = items.reduce<Record<string, MenuAvailabilityItem[]>>((acc, item) => {
    if (!acc[item.category]) {
      acc[item.category] = [];
    }
    acc[item.category].push(item);
    return acc;
  }, {});

  return (
    <div className="bg-surface rounded-xl border border-border overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between">
          <h2 className={cn("text-sm font-semibold uppercase tracking-wider", titleColor)}>
            {title}
          </h2>
          <span className="text-xs text-text-muted bg-surface-light px-2 py-0.5 rounded-full">
            {count}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-5 max-h-[calc(100vh-320px)] overflow-y-auto">
        {items.length === 0 ? (
          <p className="text-center text-text-muted text-sm py-8">{emptyMessage}</p>
        ) : (
          Object.entries(itemsByCategory).map(([category, categoryItems]) => (
            <div key={category}>
              <h3 className="heading-4 mb-2 px-1">
                {category} ({categoryItems.length})
              </h3>
              <div className="space-y-1.5">
                {categoryItems.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-xl border border-border bg-surface-light/55 p-3.5 transition-all duration-200 ease-out dark:border-white/[0.09] dark:bg-white/[0.025] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.035]"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">
                        {item.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {item.price_cents && (
                          <span className="text-xs text-text-muted">
                            ${(item.price_cents / 100).toFixed(2)}
                          </span>
                        )}
                        {showReason && (
                          <span className="text-[11px] text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full">
                            Out of stock
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

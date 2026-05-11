"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Globe, Loader2, RefreshCw } from "lucide-react";

interface DomainStatePayload {
  ok?: boolean;
  auto_purchase_domain: boolean;
  proposed_domain: string | null;
  proposed_domain_tld: string | null;
  proposed_domain_price_usd: number | null;
  domain_purchase_status: string;
  domain_order_id: string | null;
  domain_order_status: string | null;
  domain_selected_at: string | null;
  domain_purchased_at: string | null;
  custom_domain: string | null;
  vercel_project_id: string | null;
  vercel_project_name: string | null;
  vercel_deployment_id: string | null;
  vercel_deployment_url: string | null;
  vercel_domain_verified: boolean;
  domain_last_error: string | null;
  domain_last_error_at: string | null;
  effective_live_a2p_url: string | null;
  effective_sandbox_url: string | null;
  recheck_result?: string;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function titleCase(value: string) {
  return String(value || "unknown")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function DomainAutomationPanel({ restaurantId }: { restaurantId: string }) {
  const [data, setData] = useState<DomainStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setRefreshing(true);
    }
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurantId}/agency/domain`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Failed to load domain automation state");
      }
      setData(payload as DomainStatePayload);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load domain automation state");
    } finally {
      setLoading(false);
      if (!silent) {
        setRefreshing(false);
      }
    }
  }, [restaurantId]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const runRecheck = async () => {
    setRechecking(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurantId}/agency/domain`, {
        method: "POST",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Domain recheck failed");
      }
      setData(payload as DomainStatePayload);
      setMessage("Domain recheck completed and workflow resume was enqueued.");
    } catch (recheckError) {
      setError(recheckError instanceof Error ? recheckError.message : "Domain recheck failed");
    } finally {
      setRechecking(false);
    }
  };

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
            <Globe className="w-4 h-4" />
            Domain Automation
          </h2>
          <p className="text-sm text-text-muted">
            End-to-end domain proposal, optional purchase, Vercel deployment, and A2P URL readiness.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() => load(false)}
            disabled={refreshing}
          >
            {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={runRecheck}
            disabled={rechecking}
          >
            {rechecking ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Recheck Domain Status
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-text-muted flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading domain state...
        </div>
      ) : null}

      {error ? (
        <div className="alert alert-error text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div className="alert alert-success text-sm">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">AUTO_PURCHASE_DOMAIN</p>
              <p className="text-sm font-medium">{data.auto_purchase_domain ? "true" : "false"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Domain Status</p>
              <p className="text-sm font-medium">{titleCase(data.domain_purchase_status)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Proposed (not purchased)</p>
              <p className="text-sm font-medium">{data.proposed_domain || "—"}</p>
              <p className="text-xs text-text-muted">
                {data.proposed_domain_price_usd != null ? `$${Number(data.proposed_domain_price_usd).toFixed(2)}` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Owned/Purchased</p>
              <p className="text-sm font-medium">{data.custom_domain || "—"}</p>
              <p className="text-xs text-text-muted">
                verified {data.vercel_domain_verified ? "yes" : "no"}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Vercel Project</p>
              <p className="text-sm font-medium">{data.vercel_project_name || "—"}</p>
              <p className="text-xs text-text-muted">{data.vercel_project_id || "—"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Deployment</p>
              <p className="text-sm font-medium">{data.vercel_deployment_id || "—"}</p>
              <p className="text-xs text-text-muted break-all">{data.vercel_deployment_url || "—"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Effective A2P Live URL</p>
              <p className="text-sm font-medium break-all">{data.effective_live_a2p_url || "—"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Effective Sandbox URL</p>
              <p className="text-sm font-medium break-all">{data.effective_sandbox_url || "—"}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Order ID / Status</p>
              <p className="text-sm font-medium">{data.domain_order_id || "—"}</p>
              <p className="text-xs text-text-muted">{data.domain_order_status || "—"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Selected / Purchased At</p>
              <p className="text-sm font-medium">{formatDate(data.domain_selected_at)}</p>
              <p className="text-xs text-text-muted">{formatDate(data.domain_purchased_at)}</p>
            </div>
          </div>

          {data.domain_last_error ? (
            <div className="alert alert-warning text-sm">
              <AlertCircle className="w-4 h-4" />
              <span>
                {data.domain_last_error} ({formatDate(data.domain_last_error_at)})
              </span>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, Search } from "lucide-react";
import DataFreshnessBadge from "@/components/admin/metrics/DataFreshnessBadge";
import FinanceInputPanel from "@/components/admin/metrics/FinanceInputPanel";
import FinanceTrendCharts from "@/components/admin/metrics/FinanceTrendCharts";
import KpiCards from "@/components/admin/metrics/KpiCards";
import NdrCohortChart from "@/components/admin/metrics/NdrCohortChart";
import RetentionHeatmap from "@/components/admin/metrics/RetentionHeatmap";

type DrilldownMetric = "revenue" | "burn" | "gross_margin" | "ndr" | "retention";

interface DashboardPayload {
  as_of: string;
  cards: {
    mrr_active_cents: number;
    revenue_mtd_cents: number;
    net_burn_last_month_cents: number | null;
    runway_months: number | null;
    gross_margin_last_month_pct: number | null;
    ndr_12m_pct: number | null;
  };
  series: {
    monthly_revenue: Array<{ month: string; revenue_cents: number }>;
    monthly_net_burn: Array<{
      month: string;
      revenue_cents: number;
      cogs_cents: number;
      opex_cents: number;
      total_costs_cents: number;
      net_burn_cents: number;
    }>;
    monthly_gross_margin: Array<{
      month: string;
      revenue_cents: number;
      cogs_cents: number;
      gross_margin_pct: number | null;
    }>;
    logo_retention: Array<{
      cohort_month: string;
      months_since_cohort: number;
      logos_retained: number;
      cohort_size: number;
      retention_pct: number | null;
    }>;
    ndr_cohorts: Array<{
      cohort_month: string;
      months_since_cohort: number;
      start_revenue_cents: number;
      cohort_revenue_cents: number;
      ndr_pct: number | null;
    }>;
  };
  alerts: {
    ndr_below_100: boolean;
    gross_margin_deterioration: boolean;
    runway_below_threshold: boolean;
  };
  freshness: {
    billing_last_event_at: string | null;
    finance_last_cost_entry_at: string | null;
    finance_last_cash_snapshot_at: string | null;
    generated_at: string;
    billing_stale: boolean;
    cost_entries_stale: boolean;
    cash_snapshot_stale: boolean;
    stale: boolean;
  };
}

interface DrilldownPayload {
  metric: DrilldownMetric;
  filters: {
    month: string | null;
    cohort_month: string | null;
    months_since_cohort: number | null;
    limit: number;
  };
  summary_rows?: unknown[];
  rows: unknown[];
  row_count: number;
}

function isDashboardPayload(payload: unknown): payload is DashboardPayload {
  return Boolean(payload && typeof payload === "object" && "cards" in payload && "series" in payload);
}

function metricDisplayName(metric: DrilldownMetric): string {
  switch (metric) {
    case "revenue":
      return "Revenue";
    case "burn":
      return "Net Burn";
    case "gross_margin":
      return "Gross Margin";
    case "ndr":
      return "NDR";
    case "retention":
      return "Retention";
    default:
      return metric;
  }
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "[object]";
    }
  }
  return String(value);
}

export default function AdminMetricsPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownPayload | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/metrics", { cache: "no-store" });
      const payload = (await response.json()) as unknown;

      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "error" in payload
            ? String((payload as { error?: unknown }).error)
            : "Failed to load admin metrics";
        setError(message);
        setLoading(false);
        return;
      }

      if (!isDashboardPayload(payload)) {
        setError("Metrics payload shape is invalid");
        setLoading(false);
        return;
      }

      setData(payload);
    } catch {
      setError("Failed to load admin metrics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  const runDrilldown = useCallback(
    async (metric: DrilldownMetric, filters?: Record<string, string | number>) => {
      setDrilldownLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("metric", metric);
        if (filters) {
          for (const [key, value] of Object.entries(filters)) {
            params.set(key, String(value));
          }
        }

        const response = await fetch(`/api/admin/metrics/drilldown?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as DrilldownPayload & { error?: string };

        if (!response.ok) {
          throw new Error(payload.error || "Drilldown request failed");
        }

        setDrilldown(payload);
      } catch (drilldownError) {
        const message =
          drilldownError instanceof Error
            ? drilldownError.message
            : "Failed to load drilldown";
        setDrilldown({
          metric,
          filters: {
            month: null,
            cohort_month: null,
            months_since_cohort: null,
            limit: 0,
          },
          rows: [],
          row_count: 0,
          summary_rows: [{ error: message }],
        });
      } finally {
        setDrilldownLoading(false);
      }
    },
    []
  );

  const drilldownColumns = useMemo(() => {
    const firstRow = drilldown?.rows?.[0];
    if (!firstRow || typeof firstRow !== "object") {
      return [];
    }
    return Object.keys(firstRow as Record<string, unknown>);
  }, [drilldown]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Metrics</h1>
          <p className="text-text-secondary mt-1">Loading...</p>
        </div>
        <div className="card h-48 flex items-center justify-center text-text-muted">
          Loading metrics dashboard...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Metrics</h1>
          <p className="text-text-secondary mt-1">Admin KPI dashboard</p>
        </div>
        <div className="card bg-error/10 border border-error/20 flex items-center justify-between gap-4">
          <div>
            <p className="text-error font-medium">Failed to load metrics</p>
            <p className="text-sm text-text-secondary mt-1">{error || "Unknown error"}</p>
          </div>
          <button className="btn btn-secondary" onClick={() => void loadMetrics()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Metrics</h1>
          <p className="text-text-secondary mt-1">
            Revenue, burn, runway, margin, and retention metrics for B2B SaaS operations.
          </p>
          <p className="text-xs text-text-muted mt-1">As of: {new Date(data.as_of).toLocaleString()}</p>
        </div>
        <button className="btn btn-secondary" onClick={() => void loadMetrics()}>
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      {(data.alerts.ndr_below_100 ||
        data.alerts.gross_margin_deterioration ||
        data.alerts.runway_below_threshold) && (
        <div className="card bg-warning/10 border border-warning/20">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-warning mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-text-primary">Metric Alerts</p>
              {data.alerts.ndr_below_100 && (
                <p className="text-sm text-text-secondary">NDR at 12 months is below 100%.</p>
              )}
              {data.alerts.gross_margin_deterioration && (
                <p className="text-sm text-text-secondary">Gross margin is deteriorating month-over-month.</p>
              )}
              {data.alerts.runway_below_threshold && (
                <p className="text-sm text-text-secondary">Runway is below the threshold.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <DataFreshnessBadge freshness={data.freshness} />

      <KpiCards
        cards={data.cards}
        series={{
          monthly_revenue: data.series.monthly_revenue,
          monthly_net_burn: data.series.monthly_net_burn,
          monthly_gross_margin: data.series.monthly_gross_margin,
          ndr_cohorts: data.series.ndr_cohorts,
        }}
        onDrilldown={(metric, filters) => void runDrilldown(metric, filters)}
      />

      <FinanceTrendCharts
        monthlyRevenue={data.series.monthly_revenue}
        monthlyBurn={data.series.monthly_net_burn}
        monthlyGrossMargin={data.series.monthly_gross_margin}
        onDrilldown={(metric, filters) => void runDrilldown(metric, filters)}
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <RetentionHeatmap
          rows={data.series.logo_retention}
          onDrilldown={(metric, filters) => void runDrilldown(metric, filters)}
        />
        <NdrCohortChart
          rows={data.series.ndr_cohorts}
          onDrilldown={(metric, filters) => void runDrilldown(metric, filters)}
        />
      </div>

      <FinanceInputPanel onSaved={() => void loadMetrics()} />

      <div className="card">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-lg font-semibold text-text-primary">Drilldown</h3>
            <p className="text-sm text-text-muted mt-1">
              Underlying rows for selected metric slices.
            </p>
          </div>
          {drilldown && (
            <span className="badge badge-primary">
              {metricDisplayName(drilldown.metric)} ({drilldown.row_count})
            </span>
          )}
        </div>

        {drilldownLoading ? (
          <div className="h-40 flex items-center justify-center text-text-muted">
            Loading drilldown rows...
          </div>
        ) : !drilldown ? (
          <div className="h-40 flex items-center justify-center text-text-muted">
            <Search className="w-4 h-4 mr-2" />
            Select a drilldown action from a KPI card or chart.
          </div>
        ) : drilldown.rows.length === 0 ? (
          <div className="h-40 flex items-center justify-center text-text-muted">
            No rows found for this filter.
          </div>
        ) : (
          <div className="overflow-auto border border-border rounded-xl">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-surface-light/60">
                  {drilldownColumns.map((column) => (
                    <th key={column} className="text-left text-text-muted px-3 py-2 whitespace-nowrap">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {drilldown.rows.map((row, index) => {
                  const typedRow = row as Record<string, unknown>;
                  return (
                    <tr key={index} className="border-t border-border">
                      {drilldownColumns.map((column) => (
                        <td key={`${index}-${column}`} className="px-3 py-2 whitespace-nowrap text-text-primary">
                          {renderValue(typedRow[column])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

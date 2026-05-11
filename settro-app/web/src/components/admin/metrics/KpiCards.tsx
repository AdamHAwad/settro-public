"use client";

import { DollarSign, Flame, Gauge, Percent, RefreshCw, Users } from "lucide-react";

type DrilldownMetric = "revenue" | "burn" | "gross_margin" | "ndr" | "retention";

interface KpiCardsProps {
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
    monthly_net_burn: Array<{ month: string; net_burn_cents: number }>;
    monthly_gross_margin: Array<{ month: string; gross_margin_pct: number | null }>;
    ndr_cohorts: Array<{ cohort_month: string; months_since_cohort: number; ndr_pct: number | null }>;
  };
  onDrilldown: (metric: DrilldownMetric, filters?: Record<string, string | number>) => void;
}

function formatCurrencyCents(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value / 100);
}

function formatPercent(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return `${value.toFixed(1)}%`;
}

function delta(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

function renderDelta(value: number | null): JSX.Element {
  if (value === null) {
    return <span className="text-xs text-text-muted">No prior period</span>;
  }
  const rounded = Math.abs(value).toFixed(1);
  const positive = value >= 0;

  return (
    <span className={`text-xs ${positive ? "text-success" : "text-error"}`}>
      {positive ? "+" : "-"}
      {rounded}% vs prior period
    </span>
  );
}

function periodMonthLabel(month: string | null): string {
  if (!month) {
    return "No data";
  }
  const date = new Date(`${month}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return month;
  }
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export default function KpiCards({ cards, series, onDrilldown }: KpiCardsProps) {
  const revenueSeries = [...series.monthly_revenue].sort((a, b) => a.month.localeCompare(b.month));
  const burnSeries = [...series.monthly_net_burn].sort((a, b) => a.month.localeCompare(b.month));
  const marginSeries = [...series.monthly_gross_margin]
    .filter((row) => row.gross_margin_pct !== null)
    .sort((a, b) => a.month.localeCompare(b.month));

  const revenuePrevious = revenueSeries.length > 1 ? revenueSeries[revenueSeries.length - 2].revenue_cents : null;
  const burnLast = burnSeries.length > 0 ? burnSeries[burnSeries.length - 1] : null;
  const burnPrevious = burnSeries.length > 1 ? burnSeries[burnSeries.length - 2].net_burn_cents : null;
  const marginPrevious =
    marginSeries.length > 1 ? marginSeries[marginSeries.length - 2].gross_margin_pct : null;

  const ndr12Series = series.ndr_cohorts
    .filter((row) => row.months_since_cohort === 12 && row.ndr_pct !== null)
    .sort((a, b) => a.cohort_month.localeCompare(b.cohort_month));
  const ndr12Previous =
    ndr12Series.length > 1 ? ndr12Series[ndr12Series.length - 2].ndr_pct : null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      <div className="card">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-text-secondary">Active MRR</p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {formatCurrencyCents(cards.mrr_active_cents)}
            </p>
            <span className="text-xs text-text-muted">Contracted recurring</span>
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-success">
            <RefreshCw className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-text-secondary">Revenue MTD (Cash)</p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {formatCurrencyCents(cards.revenue_mtd_cents)}
            </p>
            {renderDelta(delta(cards.revenue_mtd_cents, revenuePrevious))}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-primary">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-4"
          onClick={() => onDrilldown("revenue")}
        >
          Drilldown
        </button>
      </div>

      <div className="card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-text-secondary">
              Net Burn ({periodMonthLabel(burnLast?.month || null)})
            </p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {formatCurrencyCents(cards.net_burn_last_month_cents)}
            </p>
            {renderDelta(delta(cards.net_burn_last_month_cents, burnPrevious))}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-error">
            <Flame className="w-5 h-5" />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-4"
          onClick={() => onDrilldown("burn", burnLast?.month ? { month: burnLast.month } : undefined)}
        >
          Drilldown
        </button>
      </div>

      <div className="card">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-text-secondary">Runway</p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {cards.runway_months !== null ? `${cards.runway_months.toFixed(1)} months` : "—"}
            </p>
            <span className="text-xs text-text-muted">Trailing 3-month burn basis</span>
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-accent">
            <Gauge className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-text-secondary">Gross Margin (Last Month)</p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {formatPercent(cards.gross_margin_last_month_pct)}
            </p>
            {renderDelta(delta(cards.gross_margin_last_month_pct, marginPrevious))}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-success">
            <Percent className="w-5 h-5" />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-4"
          onClick={() =>
            onDrilldown(
              "gross_margin",
              marginSeries.length > 0
                ? { month: marginSeries[marginSeries.length - 1].month }
                : undefined
            )
          }
        >
          Drilldown
        </button>
      </div>

      <div className="card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-text-secondary">NDR (12M)</p>
            <p className="text-2xl font-bold text-text-primary mt-1">
              {formatPercent(cards.ndr_12m_pct)}
            </p>
            {renderDelta(delta(cards.ndr_12m_pct, ndr12Previous))}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-light text-primary">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-4"
          onClick={() => onDrilldown("ndr", { months_since_cohort: 12 })}
        >
          Drilldown
        </button>
      </div>
    </div>
  );
}

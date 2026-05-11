"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type DrilldownMetric = "revenue" | "burn" | "gross_margin" | "ndr" | "retention";

interface FinanceTrendChartsProps {
  monthlyRevenue: Array<{ month: string; revenue_cents: number }>;
  monthlyBurn: Array<{ month: string; net_burn_cents: number }>;
  monthlyGrossMargin: Array<{ month: string; gross_margin_pct: number | null }>;
  onDrilldown: (metric: DrilldownMetric, filters?: Record<string, string | number>) => void;
}

function monthLabel(month: string): string {
  const d = new Date(`${month}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return month;
  }
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value / 100);
}

export default function FinanceTrendCharts({
  monthlyRevenue,
  monthlyBurn,
  monthlyGrossMargin,
  onDrilldown,
}: FinanceTrendChartsProps) {
  const mergedByMonth = new Map<string, { month: string; label: string; revenue_cents: number; net_burn_cents: number }>();

  for (const row of monthlyRevenue) {
    mergedByMonth.set(row.month, {
      month: row.month,
      label: monthLabel(row.month),
      revenue_cents: row.revenue_cents,
      net_burn_cents: 0,
    });
  }

  for (const row of monthlyBurn) {
    const current = mergedByMonth.get(row.month);
    if (current) {
      current.net_burn_cents = row.net_burn_cents;
    } else {
      mergedByMonth.set(row.month, {
        month: row.month,
        label: monthLabel(row.month),
        revenue_cents: 0,
        net_burn_cents: row.net_burn_cents,
      });
    }
  }

  const financeTrendData = [...mergedByMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  const marginData = monthlyGrossMargin
    .map((row) => ({
      month: row.month,
      label: monthLabel(row.month),
      gross_margin_pct: row.gross_margin_pct,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const latestFinanceMonth = financeTrendData.length > 0 ? financeTrendData[financeTrendData.length - 1].month : null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="card">
        <div className="flex items-center justify-between mb-4 gap-4">
          <h3 className="text-lg font-semibold text-text-primary">Revenue vs Net Burn</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onDrilldown("revenue", latestFinanceMonth ? { month: latestFinanceMonth } : undefined)}
            >
              Revenue Drilldown
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onDrilldown("burn", latestFinanceMonth ? { month: latestFinanceMonth } : undefined)}
            >
              Burn Drilldown
            </button>
          </div>
        </div>

        {financeTrendData.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-text-muted">
            No finance trend data yet.
          </div>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={financeTrendData} margin={{ top: 10, right: 10, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3e" />
                <XAxis dataKey="label" stroke="#71717a" tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#71717a"
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => `$${Math.round((value as number) / 1000)}k`}
                />
                <Tooltip
                  formatter={(value, name) => {
                    const raw = Array.isArray(value) ? value[0] : value;
                    const numeric = Number(raw || 0);
                    return [formatCurrency(numeric), name || "Value"];
                  }}
                  contentStyle={{
                    backgroundColor: "#1a1a2e",
                    border: "1px solid #2a2a3e",
                    borderRadius: "8px",
                    color: "#fff",
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="revenue_cents"
                  name="Revenue"
                  stroke="#22c55e"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="net_burn_cents"
                  name="Net Burn"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 gap-4">
          <h3 className="text-lg font-semibold text-text-primary">Gross Margin Trend</h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              onDrilldown(
                "gross_margin",
                marginData.length > 0
                  ? { month: marginData[marginData.length - 1].month }
                  : undefined
              )
            }
          >
            Gross Margin Drilldown
          </button>
        </div>

        {marginData.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-text-muted">
            No gross margin data yet.
          </div>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={marginData} margin={{ top: 10, right: 10, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3e" />
                <XAxis dataKey="label" stroke="#71717a" tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#71717a"
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 100]}
                  tickFormatter={(value) => `${value}%`}
                />
                <Tooltip
                  formatter={(value) => {
                    const raw = Array.isArray(value) ? value[0] : value;
                    if (raw === null || raw === undefined || raw === "") {
                      return ["—", "Gross Margin"];
                    }
                    const numeric = Number(raw);
                    if (!Number.isFinite(numeric)) {
                      return ["—", "Gross Margin"];
                    }
                    return [`${numeric.toFixed(1)}%`, "Gross Margin"];
                  }}
                  contentStyle={{
                    backgroundColor: "#1a1a2e",
                    border: "1px solid #2a2a3e",
                    borderRadius: "8px",
                    color: "#fff",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="gross_margin_pct"
                  name="Gross Margin"
                  stroke="#60a5fa"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

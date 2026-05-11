"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type DrilldownMetric = "revenue" | "burn" | "gross_margin" | "ndr" | "retention";

interface NdrRow {
  cohort_month: string;
  months_since_cohort: number;
  ndr_pct: number | null;
}

interface NdrCohortChartProps {
  rows: NdrRow[];
  onDrilldown: (metric: DrilldownMetric, filters?: Record<string, string | number>) => void;
}

const COHORT_COLORS = [
  "#22c55e",
  "#60a5fa",
  "#f97316",
  "#a78bfa",
  "#facc15",
  "#14b8a6",
  "#f43f5e",
  "#84cc16",
];

function cohortLabel(month: string): string {
  const d = new Date(`${month}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return month;
  }
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

export default function NdrCohortChart({ rows, onDrilldown }: NdrCohortChartProps) {
  const filtered = rows.filter((row) => row.ndr_pct !== null && row.months_since_cohort <= 12);

  if (filtered.length === 0) {
    return (
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary">NDR Cohort Curves</h3>
          <button className="btn btn-secondary btn-sm" onClick={() => onDrilldown("ndr")}>
            Drilldown
          </button>
        </div>
        <div className="h-64 flex items-center justify-center text-text-muted">
          Not enough NDR cohort history yet.
        </div>
      </div>
    );
  }

  const cohorts = [...new Set(filtered.map((row) => row.cohort_month))]
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 6);

  const cohortSet = new Set(cohorts);
  const pivot = new Map<number, Record<string, number | string | null>>();

  for (const row of filtered) {
    if (!cohortSet.has(row.cohort_month)) {
      continue;
    }
    const current =
      pivot.get(row.months_since_cohort) ||
      ({
        months_since_cohort: row.months_since_cohort,
      } as Record<string, number | string | null>);

    current[row.cohort_month] = row.ndr_pct;
    pivot.set(row.months_since_cohort, current);
  }

  const chartData = [...pivot.values()].sort(
    (a, b) => Number(a.months_since_cohort) - Number(b.months_since_cohort)
  );

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4 gap-4">
        <h3 className="text-lg font-semibold text-text-primary">NDR Cohort Curves</h3>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => onDrilldown("ndr", { months_since_cohort: 12 })}
        >
          12M Drilldown
        </button>
      </div>

      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 10, left: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3e" />
            <XAxis
              dataKey="months_since_cohort"
              stroke="#71717a"
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke="#71717a"
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) => `${value}%`}
              domain={[0, 200]}
            />
            <Tooltip
              formatter={(value, name) => {
                const raw = Array.isArray(value) ? value[0] : value;
                const numeric = Number(raw);
                return [
                  Number.isFinite(numeric) ? `${numeric.toFixed(1)}%` : "—",
                  `Cohort ${cohortLabel(String(name || ""))}`,
                ];
              }}
              labelFormatter={(value) => `Month ${value}`}
              contentStyle={{
                backgroundColor: "#1a1a2e",
                border: "1px solid #2a2a3e",
                borderRadius: "8px",
                color: "#fff",
              }}
            />
            <Legend formatter={(value) => cohortLabel(value)} />
            <ReferenceLine y={100} stroke="#f97316" strokeDasharray="6 3" label="100%" />

            {cohorts.map((cohort, index) => (
              <Line
                key={cohort}
                type="monotone"
                dataKey={cohort}
                name={cohort}
                stroke={COHORT_COLORS[index % COHORT_COLORS.length]}
                strokeWidth={2}
                dot={{ r: 2 }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

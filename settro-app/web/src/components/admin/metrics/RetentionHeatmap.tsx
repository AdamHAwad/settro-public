"use client";

type DrilldownMetric = "revenue" | "burn" | "gross_margin" | "ndr" | "retention";

interface RetentionRow {
  cohort_month: string;
  months_since_cohort: number;
  logos_retained: number;
  cohort_size: number;
  retention_pct: number | null;
}

interface RetentionHeatmapProps {
  rows: RetentionRow[];
  onDrilldown: (metric: DrilldownMetric, filters?: Record<string, string | number>) => void;
}

function monthLabel(month: string): string {
  const d = new Date(`${month}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return month;
  }
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

function retentionColor(value: number | null): string {
  if (value === null) {
    return "rgba(71, 85, 105, 0.15)";
  }
  const alpha = Math.min(0.9, Math.max(0.15, value / 100));
  return `rgba(34, 197, 94, ${alpha.toFixed(2)})`;
}

export default function RetentionHeatmap({ rows, onDrilldown }: RetentionHeatmapProps) {
  const filteredRows = rows.filter((row) => row.months_since_cohort <= 12);
  const cohorts = [...new Set(filteredRows.map((row) => row.cohort_month))]
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 10);
  const months = [...new Set(filteredRows.map((row) => row.months_since_cohort))]
    .sort((a, b) => a - b)
    .filter((value) => value <= 12);

  const matrix = new Map<string, RetentionRow>();
  for (const row of filteredRows) {
    matrix.set(`${row.cohort_month}:${row.months_since_cohort}`, row);
  }

  if (cohorts.length === 0 || months.length === 0) {
    return (
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary">Logo Retention Heatmap</h3>
          <button className="btn btn-secondary btn-sm" onClick={() => onDrilldown("retention")}>
            Drilldown
          </button>
        </div>
        <div className="h-48 flex items-center justify-center text-text-muted">
          Not enough cohort data yet.
        </div>
      </div>
    );
  }

  return (
    <div className="card overflow-x-auto">
      <div className="flex items-center justify-between mb-4 gap-4">
        <h3 className="text-lg font-semibold text-text-primary">Logo Retention Heatmap</h3>
        <button className="btn btn-secondary btn-sm" onClick={() => onDrilldown("retention")}>
          Drilldown
        </button>
      </div>

      <table className="min-w-full text-sm border-separate border-spacing-1">
        <thead>
          <tr>
            <th className="text-left text-text-muted px-2 py-1">Cohort</th>
            {months.map((monthAge) => (
              <th key={monthAge} className="text-left text-text-muted px-2 py-1">
                M{monthAge}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((cohort) => (
            <tr key={cohort}>
              <td className="px-2 py-1 text-text-primary whitespace-nowrap">
                {monthLabel(cohort)}
              </td>
              {months.map((monthAge) => {
                const row = matrix.get(`${cohort}:${monthAge}`) || null;
                const retention = row?.retention_pct ?? null;

                return (
                  <td key={`${cohort}-${monthAge}`} className="px-1 py-1">
                    <button
                      type="button"
                      className="w-16 h-9 rounded text-xs font-medium text-black/90"
                      style={{ backgroundColor: retentionColor(retention) }}
                      onClick={() =>
                        onDrilldown("retention", {
                          cohort_month: cohort,
                          months_since_cohort: monthAge,
                        })
                      }
                    >
                      {retention === null ? "—" : `${retention.toFixed(0)}%`}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

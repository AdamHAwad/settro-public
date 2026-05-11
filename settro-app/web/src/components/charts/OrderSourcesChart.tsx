"use client";

import { memo, useMemo } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";
import { chartTheme } from "@/lib/chart-theme";

export interface OrderSourceData {
  source: string;
  count: number;
  percentage: number;
}

interface OrderSourcesChartProps {
  data: OrderSourceData[];
}

const COLORS: Record<string, string> = {
  "Missed Call": "#f97316", // orange
  "SMS": "#22c55e", // green
  "Instagram": "#e879f9", // pink/purple (Instagram brand)
  "Facebook": "#3b82f6", // blue (Facebook brand)
  "Other": "#71717a", // gray
};

function OrderSourcesChartComponent({ data }: OrderSourcesChartProps) {
  // Filter out zero-count sources for cleaner display.
  const filteredData = useMemo(() => data.filter((d) => d.count > 0), [data]);

  // Transform data for recharts (add name field for legend/tooltip).
  const chartData = useMemo(
    () =>
      filteredData.map((d) => ({
        name: d.source,
        value: d.count,
        percentage: d.percentage,
      })),
    [filteredData]
  );

  const hasData = chartData.length > 0;

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Order Sources</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No completed orders for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Order Sources</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              paddingAngle={2}
              dataKey="value"
              nameKey="name"
            >
              {chartData.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={COLORS[entry.name] || COLORS["Other"]}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={chartTheme.tooltip.contentStyle}
              itemStyle={chartTheme.tooltip.itemStyle}
              labelStyle={chartTheme.tooltip.labelStyle}
              wrapperStyle={{ color: "#ffffff" }}
              formatter={(value, name, props) => {
                const item = props.payload as { percentage: number };
                return [
                  <span key="value" style={{ color: "#ffffff" }}>
                    {`${value} orders (${item.percentage}%)`}
                  </span>,
                  <span key="name" style={{ color: "#ffffff" }}>
                    {String(name)}
                  </span>,
                ];
              }}
            />
            <Legend
              verticalAlign="bottom"
              height={36}
              formatter={(value) => (
                <span style={{ color: "#a1a1aa" }}>{value}</span>
              )}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      {/* Summary below chart */}
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {filteredData.map((item) => (
          <div key={item.source} className="flex items-center gap-2">
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: COLORS[item.source] || COLORS["Other"] }}
            />
            <span className="text-text-muted">
              {item.source}: <span className="text-text-primary font-medium">{item.count}</span>
              <span className="text-text-muted ml-1">({item.percentage}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const OrderSourcesChart = memo(OrderSourcesChartComponent);

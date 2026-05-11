"use client";

import { memo, useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { chartTheme } from "@/lib/chart-theme";

interface ResponseTimeData {
  bucket: string;
  count: number;
}

interface ResponseTimeChartProps {
  data: ResponseTimeData[];
}

const COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];

function ResponseTimeChartComponent({ data }: ResponseTimeChartProps) {
  const hasData = useMemo(
    () => data.length > 0 && data.some((d) => d.count > 0),
    [data]
  );

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Response Time Distribution</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No response data available for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Response Time Distribution</h3>
      <p className="text-sm text-text-muted mb-4">
        How quickly customers respond after receiving SMS
      </p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} vertical={false} />
            <XAxis
              dataKey="bucket"
              stroke={chartTheme.axis.tick.fill}
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke={chartTheme.axis.tick.fill}
              fontSize={12}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={chartTheme.tooltip.contentStyle}
              labelStyle={chartTheme.tooltip.labelStyle}
              itemStyle={chartTheme.tooltip.itemStyle}
              formatter={(value) => [value, "Responses"]}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]}>
              {data.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export const ResponseTimeChart = memo(ResponseTimeChartComponent);

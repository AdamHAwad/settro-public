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

interface ConversionFunnelData {
  stage: string;
  count: number;
  percentage: number;
}

interface ConversionFunnelChartProps {
  data: ConversionFunnelData[];
}

const COLORS = ["#f97316", "#fb923c", "#8b5cf6", "#a78bfa", "#22c55e"];

function ConversionFunnelChartComponent({ data }: ConversionFunnelChartProps) {
  const hasData = useMemo(
    () => data.length > 0 && data.some((d) => d.count > 0),
    [data]
  );

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Conversion Funnel</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No conversion data available for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Conversion Funnel</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 10, right: 30, left: 100, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} horizontal={false} />
            <XAxis
              type="number"
              stroke={chartTheme.axis.tick.fill}
              fontSize={12}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="stage"
              stroke={chartTheme.axis.tick.fill}
              fontSize={12}
              tickLine={false}
              axisLine={false}
              width={90}
            />
            <Tooltip
              contentStyle={chartTheme.tooltip.contentStyle}
              labelStyle={chartTheme.tooltip.labelStyle}
              itemStyle={chartTheme.tooltip.itemStyle}
              formatter={(value, _name, props) => {
                const item = props.payload as ConversionFunnelData;
                return [`${value} (${item.percentage}%)`, "Count"];
              }}
            />
            <Bar dataKey="count" radius={[0, 6, 6, 0]}>
              {data.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Legend with percentages */}
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {data.map((item, index) => (
          <div key={item.stage} className="flex items-center gap-2">
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: COLORS[index % COLORS.length] }}
            />
            <span className="text-text-muted">
              {item.stage}: <span className="text-text-primary font-medium">{item.percentage}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const ConversionFunnelChart = memo(ConversionFunnelChartComponent);

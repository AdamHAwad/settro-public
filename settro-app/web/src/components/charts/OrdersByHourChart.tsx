"use client";

import { memo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { chartTheme } from "@/lib/chart-theme";

interface OrdersByHourData {
  hour: string;
  orders: number;
}

interface OrdersByHourChartProps {
  data: OrdersByHourData[];
}

function OrdersByHourChartComponent({ data }: OrdersByHourChartProps) {
  if (data.length === 0 || data.every((d) => d.orders === 0)) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Orders by Hour</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No order data available for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Orders by Hour</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} vertical={false} />
            <XAxis
              dataKey="hour"
              stroke={chartTheme.axis.tick.fill}
              fontSize={10}
              tickLine={false}
              axisLine={false}
              interval={1}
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
              formatter={(value) => [value, "Orders"]}
            />
            <Bar
              dataKey="orders"
              fill="#f97316"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export const OrdersByHourChart = memo(OrdersByHourChartComponent);

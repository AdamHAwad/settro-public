"use client";

import { memo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { chartTheme } from "@/lib/chart-theme";

interface OrdersOverTimeData {
  date: string;
  orders: number;
}

interface OrdersOverTimeChartProps {
  data: OrdersOverTimeData[];
}

function OrdersOverTimeChartComponent({ data }: OrdersOverTimeChartProps) {
  if (data.length === 0) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Orders Over Time</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No order data available for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Orders Over Time</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="ordersGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} vertical={false} />
            <XAxis
              dataKey="date"
              stroke={chartTheme.axis.tick.fill}
              fontSize={12}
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
              formatter={(value) => [value, "Orders"]}
            />
            <Area
              type="monotone"
              dataKey="orders"
              stroke="#22c55e"
              strokeWidth={2.5}
              fill="url(#ordersGradient)"
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export const OrdersOverTimeChart = memo(OrdersOverTimeChartComponent);

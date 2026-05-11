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
} from "recharts";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { chartTheme } from "@/lib/chart-theme";

export interface PopularItemData {
  name: string;
  count: number;
  revenue: number;
  trend: "up" | "down" | "stable";
  trendPercent: number;
}

interface PopularItemsChartProps {
  byCount: PopularItemData[];
  byRevenue: PopularItemData[];
}

function TrendBadge({ trend, percent }: { trend: "up" | "down" | "stable"; percent: number }) {
  if (trend === "up") {
    return (
      <span className="flex items-center text-success text-xs">
        <TrendingUp className="w-3 h-3 mr-0.5" />
        +{percent}%
      </span>
    );
  }
  if (trend === "down") {
    return (
      <span className="flex items-center text-accent text-xs">
        <TrendingDown className="w-3 h-3 mr-0.5" />
        -{percent}%
      </span>
    );
  }
  return (
    <span className="flex items-center text-text-muted text-xs">
      <Minus className="w-3 h-3 mr-0.5" />
      0%
    </span>
  );
}

function truncateName(name: string, maxLength: number = 20): string {
  if (name.length <= maxLength) return name;
  return name.substring(0, maxLength - 3) + "...";
}

function PopularItemsChartComponent({ byCount, byRevenue }: PopularItemsChartProps) {
  const hasData = useMemo(() => byCount.length > 0 || byRevenue.length > 0, [byCount, byRevenue]);
  const risingItems = useMemo(
    () => byCount.filter((item) => item.trend === "up").slice(0, 5),
    [byCount]
  );
  const decliningItems = useMemo(
    () => byCount.filter((item) => item.trend === "down").slice(0, 5),
    [byCount]
  );

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Popular Items</h3>
        <div className="h-64 flex items-center justify-center text-text-muted">
          No order item data available for this time period
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Popular Items</h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 10 by Order Count */}
        <div>
          <h4 className="text-sm font-medium text-text-secondary mb-3">Top 10 by Orders</h4>
          {byCount.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-text-muted text-sm">
              No data
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byCount}
                  layout="vertical"
                  margin={{ top: 5, right: 10, left: 80, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} horizontal={false} />
                  <XAxis
                    type="number"
                    stroke={chartTheme.axis.tick.fill}
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke={chartTheme.axis.tick.fill}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={75}
                    tickFormatter={(value) => truncateName(value, 12)}
                  />
                  <Tooltip
                    contentStyle={chartTheme.tooltip.contentStyle}
                    labelStyle={chartTheme.tooltip.labelStyle}
                    itemStyle={chartTheme.tooltip.itemStyle}
                    formatter={(value, _name, props) => {
                      const item = props.payload as PopularItemData;
                      return [
                        <span key="value">
                          {value} orders
                          <span className="ml-2">
                            {item.trend === "up" && `+${item.trendPercent}%`}
                            {item.trend === "down" && `-${item.trendPercent}%`}
                          </span>
                        </span>,
                        item.name,
                      ];
                    }}
                  />
                  <Bar dataKey="count" fill="#22c55e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top 10 by Revenue */}
        <div>
          <h4 className="text-sm font-medium text-text-secondary mb-3">Top 10 by Revenue</h4>
          {byRevenue.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-text-muted text-sm">
              No data
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byRevenue}
                  layout="vertical"
                  margin={{ top: 5, right: 10, left: 80, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray={chartTheme.grid.strokeDasharray} stroke={chartTheme.grid.stroke} horizontal={false} />
                  <XAxis
                    type="number"
                    stroke={chartTheme.axis.tick.fill}
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => `$${value}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke={chartTheme.axis.tick.fill}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={75}
                    tickFormatter={(value) => truncateName(value, 12)}
                  />
                  <Tooltip
                    contentStyle={chartTheme.tooltip.contentStyle}
                    labelStyle={chartTheme.tooltip.labelStyle}
                    itemStyle={chartTheme.tooltip.itemStyle}
                    formatter={(value, _name, props) => {
                      const item = props.payload as PopularItemData;
                      return [
                        <span key="value">
                          ${(value as number).toFixed(2)}
                          <span className="ml-2">
                            {item.trend === "up" && `+${item.trendPercent}%`}
                            {item.trend === "down" && `-${item.trendPercent}%`}
                          </span>
                        </span>,
                        item.name,
                      ];
                    }}
                  />
                  <Bar dataKey="revenue" fill="#8b5cf6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Trending Items Section */}
      <div className="mt-6 pt-4 border-t border-border">
        <h4 className="text-sm font-medium text-text-secondary mb-3">Trending This Period</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Trending Up */}
          <div>
            <p className="text-xs text-text-muted mb-2 flex items-center">
              <TrendingUp className="w-3 h-3 mr-1 text-success" /> Rising
            </p>
            <div className="space-y-1">
              {risingItems.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-sm">
                    <span className="text-text-primary truncate max-w-[150px]">{item.name}</span>
                    <TrendBadge trend={item.trend} percent={item.trendPercent} />
                  </div>
                ))}
              {risingItems.length === 0 && (
                <p className="text-text-muted text-xs">No rising items</p>
              )}
            </div>
          </div>

          {/* Trending Down */}
          <div>
            <p className="text-xs text-text-muted mb-2 flex items-center">
              <TrendingDown className="w-3 h-3 mr-1 text-accent" /> Declining
            </p>
            <div className="space-y-1">
              {decliningItems.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-sm">
                    <span className="text-text-primary truncate max-w-[150px]">{item.name}</span>
                    <TrendBadge trend={item.trend} percent={item.trendPercent} />
                  </div>
                ))}
              {decliningItems.length === 0 && (
                <p className="text-text-muted text-xs">No declining items</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const PopularItemsChart = memo(PopularItemsChartComponent);

"use client";

import { memo, useMemo } from "react";
import { TrendingUp, Clock, Calendar } from "lucide-react";
import { chartTheme } from "@/lib/chart-theme";

interface HeatmapCell {
  dayIndex: number;
  hour: number;
  orderCount: number;
  intensity: number; // 0-1 for color scale
}

interface DayPrediction {
  date: string;
  dayName: string;
  predictedOrders: number;
  confidence: "high" | "medium" | "low";
}

interface BusyHourPredictionsChartProps {
  heatmapData: HeatmapCell[];
  predictions: DayPrediction[];
  busiestDay: { day: string; orders: number } | null;
  busiestHour: { hour: string; orders: number } | null;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function getIntensityColor(intensity: number): string {
  if (intensity === 0) return "bg-surface-light";
  if (intensity < 0.2) return "bg-primary/20";
  if (intensity < 0.4) return "bg-primary/40";
  if (intensity < 0.6) return "bg-primary/60";
  if (intensity < 0.8) return "bg-primary/80";
  return "bg-primary";
}

function formatHour(hour: number): string {
  const ampm = hour >= 12 ? "PM" : "AM";
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${displayHour}${ampm}`;
}

function getConfidenceColor(confidence: "high" | "medium" | "low"): string {
  switch (confidence) {
    case "high":
      return "text-success";
    case "medium":
      return "text-accent";
    case "low":
      return "text-text-muted";
  }
}

function BusyHourPredictionsChartComponent({
  heatmapData,
  predictions,
  busiestDay,
  busiestHour,
}: BusyHourPredictionsChartProps) {
  // Build heatmap grid from data
  const heatmapGrid = useMemo(() => {
    const grid: (HeatmapCell | null)[][] = DAYS.map(() =>
      HOURS.map(() => null)
    );

    heatmapData.forEach((cell) => {
      if (cell.dayIndex >= 0 && cell.dayIndex < 7 && cell.hour >= 0 && cell.hour < 24) {
        grid[cell.dayIndex][cell.hour] = cell;
      }
    });

    return grid;
  }, [heatmapData]);

  const hasData = heatmapData.length > 0 && heatmapData.some((d) => d.orderCount > 0);

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">
          Busy Hour Predictions
        </h3>
        <div className="h-[400px] flex items-center justify-center text-text-muted">
          No order data available to generate predictions
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-6">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary">
          Busy Hour Predictions
        </h3>
        <div className="flex items-center gap-4 text-sm">
          {busiestDay && (
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              <span className="text-text-secondary">Busiest day:</span>
              <span className="text-text-primary font-medium">
                {busiestDay.day}
              </span>
            </div>
          )}
          {busiestHour && (
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-accent" />
              <span className="text-text-secondary">Peak hour:</span>
              <span className="text-text-primary font-medium">
                {busiestHour.hour}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Heatmap Calendar */}
      <div className="mb-6">
        <h4 className="text-sm font-medium text-text-secondary mb-3">
          Order Volume by Day & Hour
        </h4>
        <div className="overflow-x-auto">
          <div className="min-w-[600px]">
            {/* Hour labels */}
            <div className="flex mb-1">
              <div className="w-12 shrink-0" />
              {HOURS.filter((_, i) => i % 3 === 0).map((hour) => (
                <div
                  key={hour}
                  className="flex-1 text-[10px] text-text-muted text-center"
                  style={{ minWidth: "36px" }}
                >
                  {formatHour(hour)}
                </div>
              ))}
            </div>

            {/* Heatmap grid */}
            <div className="space-y-1">
              {DAYS.map((day, dayIndex) => (
                <div key={day} className="flex items-center gap-1">
                  <div className="w-12 shrink-0 text-xs text-text-secondary">
                    {day}
                  </div>
                  <div className="flex gap-[2px] flex-1">
                    {HOURS.map((hour) => {
                      const cell = heatmapGrid[dayIndex][hour];
                      const intensity = cell?.intensity || 0;
                      const orderCount = cell?.orderCount || 0;

                      return (
                        <div
                          key={hour}
                          className={`h-6 flex-1 rounded-sm transition-colors cursor-pointer hover:ring-1 hover:ring-primary ${getIntensityColor(
                            intensity
                          )}`}
                          style={{ minWidth: "12px" }}
                          title={`${day} ${formatHour(hour)}: ${orderCount} orders`}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Legend */}
            <div className="flex items-center justify-end gap-2 mt-3">
              <span className="text-xs text-text-muted">Less</span>
              <div className="flex gap-[2px]">
                <div className="w-4 h-4 rounded-sm bg-surface-light" />
                <div className="w-4 h-4 rounded-sm bg-primary/20" />
                <div className="w-4 h-4 rounded-sm bg-primary/40" />
                <div className="w-4 h-4 rounded-sm bg-primary/60" />
                <div className="w-4 h-4 rounded-sm bg-primary/80" />
                <div className="w-4 h-4 rounded-sm bg-primary" />
              </div>
              <span className="text-xs text-text-muted">More</span>
            </div>
          </div>
        </div>
      </div>

      {/* 7-Day Predictions */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp className="h-4 w-4 text-success" />
          <h4 className="text-sm font-medium text-text-secondary">
            Predicted Orders - Next 7 Days
          </h4>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {predictions.map((prediction) => (
            <div
              key={prediction.date}
              className="bg-surface-light rounded-lg p-3 text-center"
            >
              <div className="text-xs text-text-muted mb-1">
                {prediction.dayName}
              </div>
              <div className="text-lg font-semibold text-text-primary">
                {prediction.predictedOrders}
              </div>
              <div
                className={`text-[10px] ${getConfidenceColor(
                  prediction.confidence
                )}`}
              >
                {prediction.confidence} conf.
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export const BusyHourPredictionsChart = memo(BusyHourPredictionsChartComponent);

// Export types for use in page.tsx
export type { HeatmapCell, DayPrediction, BusyHourPredictionsChartProps };

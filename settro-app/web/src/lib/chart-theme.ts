/**
 * Shared Recharts theme configuration for consistent chart styling.
 * Uses CSS variables so styles auto-adapt to light/dark theme.
 */

export const chartColors = [
  "var(--chart-1, #8b5cf6)",
  "var(--chart-2, #f97316)",
  "var(--chart-3, #22c55e)",
  "var(--chart-4, #06b6d4)",
  "var(--chart-5, #ec4899)",
] as const;

export const chartTheme = {
  tooltip: {
    contentStyle: {
      backgroundColor: "var(--chart-tooltip-bg, rgba(24, 24, 27, 0.85))",
      backdropFilter: "blur(12px)",
      border: "1px solid var(--border)",
      borderRadius: "10px",
      padding: "10px 14px",
      boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.15), 0 4px 6px -4px rgba(0, 0, 0, 0.1)",
      color: "var(--foreground)",
      fontSize: "13px",
      lineHeight: "1.5",
    },
    labelStyle: {
      color: "var(--muted-foreground)",
      fontSize: "12px",
      fontWeight: 500,
      marginBottom: "4px",
    },
    itemStyle: {
      color: "var(--foreground)",
      fontSize: "13px",
      padding: "1px 0",
    },
    cursor: {
      stroke: "rgb(var(--primary))",
      strokeWidth: 1,
      strokeOpacity: 0.3,
    },
  },
  grid: {
    stroke: "var(--chart-grid, rgba(255, 255, 255, 0.04))",
    strokeDasharray: "3 3",
  },
  axis: {
    stroke: "var(--chart-grid, rgba(255, 255, 255, 0.06))",
    tick: {
      fill: "var(--text-muted)",
      fontSize: 12,
    },
  },
  area: {
    dot: false as const,
    strokeWidth: 2.5,
    fillOpacity: 0.1,
  },
  bar: {
    radius: [6, 6, 0, 0] as [number, number, number, number],
    opacity: 0.85,
  },
  pie: {
    stroke: "var(--background)",
    strokeWidth: 2,
  },
} as const;

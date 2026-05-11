export type TimeFrame = "1d" | "7d" | "1m" | "1y" | "all";

export function parseTimeFrame(input?: string): TimeFrame {
  const validTimeFrames: TimeFrame[] = ["1d", "7d", "1m", "1y", "all"];
  return validTimeFrames.includes(input as TimeFrame)
    ? (input as TimeFrame)
    : "all";
}

export function getTimeSeriesLabels(timeFrame: TimeFrame): {
  dates: Date[];
  format: (date: Date) => string;
} {
  const now = new Date();
  const dates: Date[] = [];

  switch (timeFrame) {
    case "1d": {
      for (let i = 23; i >= 0; i--) {
        const d = new Date(now);
        d.setHours(now.getHours() - i, 0, 0, 0);
        dates.push(d);
      }
      return {
        dates,
        format: (d) => d.toLocaleTimeString("en-US", { hour: "numeric", hour12: true }),
      };
    }
    case "7d": {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        d.setHours(0, 0, 0, 0);
        dates.push(d);
      }
      return {
        dates,
        format: (d) => d.toLocaleDateString("en-US", { weekday: "short" }),
      };
    }
    case "1m": {
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        d.setHours(0, 0, 0, 0);
        dates.push(d);
      }
      return {
        dates,
        format: (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      };
    }
    case "1y": {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now);
        d.setMonth(now.getMonth() - i, 1);
        d.setHours(0, 0, 0, 0);
        dates.push(d);
      }
      return {
        dates,
        format: (d) => d.toLocaleDateString("en-US", { month: "short" }),
      };
    }
    case "all":
    default: {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i * 7);
        d.setHours(0, 0, 0, 0);
        dates.push(d);
      }
      return {
        dates,
        format: (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      };
    }
  }
}

export function getDateRangeForTimeFrame(timeFrame: TimeFrame): {
  start: Date | null;
  end: Date;
  previousStart: Date | null;
  previousEnd: Date | null;
} {
  const now = new Date();
  const end = now;

  switch (timeFrame) {
    case "1d": {
      const start = new Date(now);
      start.setDate(start.getDate() - 1);
      const previousEnd = new Date(start);
      const previousStart = new Date(previousEnd);
      previousStart.setDate(previousStart.getDate() - 1);
      return { start, end, previousStart, previousEnd };
    }
    case "7d": {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      const previousEnd = new Date(start);
      const previousStart = new Date(previousEnd);
      previousStart.setDate(previousStart.getDate() - 7);
      return { start, end, previousStart, previousEnd };
    }
    case "1m": {
      const start = new Date(now);
      start.setMonth(start.getMonth() - 1);
      const previousEnd = new Date(start);
      const previousStart = new Date(previousEnd);
      previousStart.setMonth(previousStart.getMonth() - 1);
      return { start, end, previousStart, previousEnd };
    }
    case "1y": {
      const start = new Date(now);
      start.setFullYear(start.getFullYear() - 1);
      const previousEnd = new Date(start);
      const previousStart = new Date(previousEnd);
      previousStart.setFullYear(previousStart.getFullYear() - 1);
      return { start, end, previousStart, previousEnd };
    }
    case "all":
    default:
      return { start: null, end, previousStart: null, previousEnd: null };
  }
}

export function formatTimeFromMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (remainingMinutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${remainingMinutes}m`;
}

export const timeFrameLabels: Record<TimeFrame, string> = {
  "1d": "Last 24 Hours",
  "7d": "Last 7 Days",
  "1m": "Last Month",
  "1y": "Last Year",
  "all": "All Time",
};

export const comparisonLabels: Record<TimeFrame, string> = {
  "1d": "vs previous day",
  "7d": "vs previous week",
  "1m": "vs previous month",
  "1y": "vs previous year",
  "all": "",
};

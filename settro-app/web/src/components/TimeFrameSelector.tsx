"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

type TimeFrame = "1d" | "7d" | "1m" | "1y" | "all";

interface TimeFrameSelectorProps {
  currentTimeFrame: TimeFrame;
}

const timeFrameOptions: { value: TimeFrame; label: string }[] = [
  { value: "1d", label: "1D" },
  { value: "7d", label: "7D" },
  { value: "1m", label: "1M" },
  { value: "1y", label: "1Y" },
  { value: "all", label: "All" },
];

function TimeFrameSelectorContent({ currentTimeFrame }: TimeFrameSelectorProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleTimeFrameChange = (timeFrame: TimeFrame) => {
    const params = new URLSearchParams(searchParams.toString());
    if (timeFrame === "all") {
      params.delete("timeframe");
    } else {
      params.set("timeframe", timeFrame);
    }
    router.push(`/dashboard?${params.toString()}`);
  };

  return (
    <div className="flex items-center gap-0.5 bg-surface rounded-lg p-1 border border-border">
      {timeFrameOptions.map((option) => (
        <button
          key={option.value}
          onClick={() => handleTimeFrameChange(option.value)}
          className={cn(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-all duration-150",
            currentTimeFrame === option.value
              ? "bg-primary text-white shadow-sm"
              : "text-text-muted hover:text-text-primary hover:bg-surface-hover"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function TimeFrameSelector(props: TimeFrameSelectorProps) {
  return (
    <Suspense fallback={null}>
      <TimeFrameSelectorContent {...props} />
    </Suspense>
  );
}

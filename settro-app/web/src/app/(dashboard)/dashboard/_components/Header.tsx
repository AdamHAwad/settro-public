import { TimeFrameSelector } from "@/components/TimeFrameSelector";
import { timeFrameLabels, type TimeFrame } from "../_lib/timeframe";

interface HeaderProps {
  timeFrame: TimeFrame;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function Header({ timeFrame }: HeaderProps) {
  return (
    <div className="flex items-start justify-between">
      <div>
        <h1 className="heading-1">{getGreeting()}</h1>
        <p className="text-sm text-text-secondary mt-1">
          Your restaurant&apos;s performance - {timeFrameLabels[timeFrame]}
        </p>
      </div>
      <TimeFrameSelector currentTimeFrame={timeFrame} />
    </div>
  );
}

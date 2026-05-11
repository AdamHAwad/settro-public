import { cn } from "@/lib/utils";
import { LucideIcon, TrendingUp, TrendingDown } from "lucide-react";

interface StatsCardProps {
  title: string;
  value: string | number;
  change?: {
    value: number;
    type: "increase" | "decrease";
    label?: string;
  };
  icon: LucideIcon;
  iconColor?: string;
  animationDelay?: number;
}

export function StatsCard({
  title,
  value,
  change,
  icon: Icon,
  iconColor = "text-primary",
  animationDelay = 0,
}: StatsCardProps) {
  return (
    <div
      className="card group hover:translate-y-[-1px] hover:shadow-elevation-2 transition-all duration-200"
      style={animationDelay ? { animationDelay: `${animationDelay}ms` } : undefined}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-sm text-text-secondary">{title}</p>
          <p className="stat-value mt-1">{value}</p>
          {change && (
            <p
              className={cn(
                "text-xs mt-2 flex items-center gap-1 tabular-nums",
                change.type === "increase" ? "text-success" : "text-error"
              )}
            >
              {change.type === "increase" ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {change.type === "increase" ? "+" : "-"}
              {Math.abs(change.value)}% {change.label || "vs previous period"}
            </p>
          )}
        </div>
        <div
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br shrink-0",
            iconColor === "text-primary" && "from-primary/20 to-primary/5",
            iconColor === "text-accent" && "from-accent/20 to-accent/5",
            iconColor === "text-success" && "from-success/20 to-success/5",
            iconColor === "text-error" && "from-error/20 to-error/5",
            iconColor === "text-chart-4" && "from-[#06b6d4]/20 to-[#06b6d4]/5",
            iconColor === "text-chart-5" && "from-[#ec4899]/20 to-[#ec4899]/5",
            !iconColor.startsWith("text-primary") &&
              !iconColor.startsWith("text-accent") &&
              !iconColor.startsWith("text-success") &&
              !iconColor.startsWith("text-error") &&
              !iconColor.startsWith("text-chart") &&
              "from-primary/20 to-primary/5",
            iconColor
          )}
        >
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

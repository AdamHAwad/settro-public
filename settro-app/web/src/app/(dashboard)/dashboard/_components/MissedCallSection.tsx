import { StatsCard } from "@/components/StatsCard";
import { formatCurrency } from "@/lib/utils";
import { Clock, DollarSign, PhoneForwarded, PhoneMissed } from "lucide-react";
import type { MissedCallRecoveryMetrics } from "../_lib/queries";
import {
  comparisonLabels,
  formatTimeFromMinutes,
  type TimeFrame,
} from "../_lib/timeframe";

interface MissedCallSectionProps {
  hasPhone: boolean;
  timeFrame: TimeFrame;
  data: MissedCallRecoveryMetrics;
}

export function MissedCallSection({ hasPhone, timeFrame, data }: MissedCallSectionProps) {
  if (!hasPhone) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="heading-3">Missed Call Recovery</h2>
        <p className="text-sm text-text-secondary">
          Track how missed calls are being converted into orders
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          title="Total Missed Calls"
          value={data.totalMissedCalls}
          change={
            data.showComparison && data.totalMissedCallsChange !== 0
              ? {
                  value: Math.abs(data.totalMissedCallsChange),
                  type: data.totalMissedCallsChange > 0 ? "increase" : "decrease",
                  label: comparisonLabels[timeFrame],
                }
              : undefined
          }
          icon={PhoneMissed}
          iconColor="text-accent"
        />
        <StatsCard
          title="Converted to Orders"
          value={data.convertedToOrders}
          change={
            data.showComparison && data.convertedToOrdersChange !== 0
              ? {
                  value: Math.abs(data.convertedToOrdersChange),
                  type: data.convertedToOrdersChange > 0 ? "increase" : "decrease",
                  label: comparisonLabels[timeFrame],
                }
              : undefined
          }
          icon={PhoneForwarded}
          iconColor="text-success"
        />
        <StatsCard
          title="Revenue Recovered"
          value={formatCurrency(data.revenueRecovered)}
          change={
            data.showComparison && data.revenueRecoveredChange !== 0
              ? {
                  value: Math.abs(data.revenueRecoveredChange),
                  type: data.revenueRecoveredChange > 0 ? "increase" : "decrease",
                  label: comparisonLabels[timeFrame],
                }
              : undefined
          }
          icon={DollarSign}
          iconColor="text-primary"
        />
        <StatsCard
          title="Avg Time to Order"
          value={
            data.avgTimeToOrder !== null
              ? formatTimeFromMinutes(data.avgTimeToOrder)
              : "N/A"
          }
          change={
            data.showComparison &&
            data.avgTimeToOrderChange !== null &&
            data.avgTimeToOrderChange !== 0
              ? {
                  value: Math.abs(data.avgTimeToOrderChange),
                  type: data.avgTimeToOrderChange > 0 ? "increase" : "decrease",
                  label: comparisonLabels[timeFrame],
                }
              : undefined
          }
          icon={Clock}
          iconColor="text-primary"
        />
      </div>
    </div>
  );
}

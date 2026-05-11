import { StatsCard } from "@/components/StatsCard";
import { formatCurrency } from "@/lib/utils";
import { DollarSign, MousePointerClick, PhoneMissed, ShoppingBag, Star, TrendingUp } from "lucide-react";
import type { CustomerFeedbackData, DashboardData } from "../_lib/queries";
import { comparisonLabels, type TimeFrame } from "../_lib/timeframe";

interface StatsSectionProps {
  hasPhone: boolean;
  timeFrame: TimeFrame;
  data: DashboardData;
  feedbackStats: CustomerFeedbackData["stats"];
}

export function StatsSection({ hasPhone, timeFrame, data, feedbackStats }: StatsSectionProps) {
  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 ${hasPhone ? "lg:grid-cols-6" : "lg:grid-cols-5"} gap-4`}>
      {hasPhone && (
        <StatsCard
          title="Missed Calls"
          value={data.missedCalls}
          change={
            data.showComparison && data.missedCallsChange !== 0
              ? {
                  value: Math.abs(data.missedCallsChange),
                  type: data.missedCallsChange > 0 ? "increase" : "decrease",
                  label: comparisonLabels[timeFrame],
                }
              : undefined
          }
          icon={PhoneMissed}
          iconColor="text-accent"
        />
      )}
      <StatsCard
        title="Orders Completed"
        value={data.ordersCompleted}
        change={
          data.showComparison && data.ordersCompletedChange !== 0
            ? {
                value: Math.abs(data.ordersCompletedChange),
                type: data.ordersCompletedChange > 0 ? "increase" : "decrease",
                label: comparisonLabels[timeFrame],
              }
            : undefined
        }
        icon={ShoppingBag}
        iconColor="text-success"
      />
      <StatsCard
        title="Revenue"
        value={formatCurrency(data.revenue)}
        change={
          data.showComparison && data.revenueChange !== 0
            ? {
                value: Math.abs(data.revenueChange),
                type: data.revenueChange > 0 ? "increase" : "decrease",
                label: comparisonLabels[timeFrame],
              }
            : undefined
        }
        icon={DollarSign}
        iconColor="text-primary"
      />
      <StatsCard
        title="5-Star Google Reviews"
        value={data.fiveStarGoogleReviews}
        change={
          data.showComparison && data.fiveStarGoogleReviewsChange !== 0
            ? {
                value: Math.abs(data.fiveStarGoogleReviewsChange),
                type: data.fiveStarGoogleReviewsChange > 0 ? "increase" : "decrease",
                label: comparisonLabels[timeFrame],
              }
            : undefined
        }
        icon={MousePointerClick}
        iconColor="text-yellow-400"
      />
      <StatsCard
        title="Response Rate"
        value={`${data.responseRate}%`}
        icon={TrendingUp}
        iconColor="text-primary"
      />
      <StatsCard
        title="Avg. Rating"
        value={feedbackStats.totalFeedback > 0 ? `${feedbackStats.averageRating.toFixed(1)}/5` : "N/A"}
        icon={Star}
        iconColor="text-yellow-400"
      />
    </div>
  );
}

"use client";

import { memo, useMemo } from "react";
import { Star, AlertTriangle, MessageSquare } from "lucide-react";
import { chartTheme } from "@/lib/chart-theme";

export interface FeedbackItem {
  id: string;
  rating: number;
  comment: string | null;
  customerName: string | null;
  createdAt: string;
}

export interface FeedbackStats {
  averageRating: number;
  totalFeedback: number;
  ratingDistribution: {
    stars: number;
    count: number;
    percentage: number;
  }[];
}

interface CustomerFeedbackChartProps {
  stats: FeedbackStats;
  recentFeedback: FeedbackItem[];
}

function StarRating({ rating, size = "md" }: { rating: number; size?: "sm" | "md" | "lg" }) {
  const sizeClasses = {
    sm: "w-3 h-3",
    md: "w-4 h-4",
    lg: "w-5 h-5",
  };

  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${sizeClasses[size]} ${
            star <= rating
              ? "text-yellow-400 fill-yellow-400"
              : "text-gray-600"
          }`}
        />
      ))}
    </div>
  );
}

function RatingBar({ stars, percentage }: { stars: number; percentage: number }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-3 text-text-secondary">{stars}</span>
      <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
      <div className="flex-1 h-2 bg-surface-elevated rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            stars >= 4 ? "bg-success" : stars === 3 ? "bg-yellow-500" : "bg-accent"
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="w-10 text-right text-text-muted">{percentage}%</span>
    </div>
  );
}

function formatTimeAgo(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 60) {
    return `${diffMins}m ago`;
  } else if (diffHours < 24) {
    return `${diffHours}h ago`;
  } else if (diffDays < 7) {
    return `${diffDays}d ago`;
  } else {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
}

function CustomerFeedbackChartComponent({ stats, recentFeedback }: CustomerFeedbackChartProps) {
  const hasData = stats.totalFeedback > 0;
  const lowRatingCount = useMemo(
    () =>
      stats.ratingDistribution
        .filter((r) => r.stars <= 3)
        .reduce((sum, r) => sum + r.count, 0),
    [stats.ratingDistribution]
  );
  const sortedDistribution = useMemo(
    () => [...stats.ratingDistribution].sort((a, b) => b.stars - a.stars),
    [stats.ratingDistribution]
  );

  if (!hasData) {
    return (
      <div className="card">
        <h3 className="font-display text-base font-semibold tracking-tight text-text-primary mb-4">Customer Feedback</h3>
        <div className="h-48 flex flex-col items-center justify-center text-text-muted">
          <MessageSquare className="w-8 h-8 mb-2 opacity-50" />
          <p>No feedback received yet</p>
          <p className="text-sm">Feedback will appear after customers rate their orders</p>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-display text-base font-semibold tracking-tight text-text-primary">Customer Feedback</h3>
          <p className="text-sm text-text-muted mt-1">
            Only 5-star ratings receive a Google review link.
          </p>
        </div>
        {lowRatingCount > 0 && (
          <div className="flex items-center gap-1 text-accent text-sm">
            <AlertTriangle className="w-4 h-4" />
            <span>{lowRatingCount} low rating{lowRatingCount > 1 ? "s" : ""}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Rating Summary */}
        <div>
          <div className="flex items-center gap-4 mb-4">
            <div className="text-center">
              <div className="text-4xl font-bold text-text-primary">
                {stats.averageRating.toFixed(1)}
              </div>
              <StarRating rating={Math.round(stats.averageRating)} size="md" />
              <div className="text-sm text-text-muted mt-1">
                {stats.totalFeedback} review{stats.totalFeedback !== 1 ? "s" : ""}
              </div>
            </div>
            <div className="flex-1 space-y-2">
              {sortedDistribution.map((dist) => (
                <RatingBar
                  key={dist.stars}
                  stars={dist.stars}
                  percentage={dist.percentage}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Recent Feedback */}
        <div>
          <h4 className="text-sm font-medium text-text-secondary mb-3">Recent Feedback</h4>
          {recentFeedback.length === 0 ? (
            <div className="h-32 flex items-center justify-center text-text-muted text-sm">
              No recent feedback
            </div>
          ) : (
            <div className="space-y-3 max-h-48 overflow-y-auto">
              {recentFeedback.map((feedback) => (
                <div
                  key={feedback.id}
                  className={`p-3 rounded-lg border ${
                    feedback.rating <= 3
                      ? "bg-accent/10 border-accent/30"
                      : "bg-surface-elevated border-border"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <StarRating rating={feedback.rating} size="sm" />
                    <span className="text-xs text-text-muted">
                      {formatTimeAgo(feedback.createdAt)}
                    </span>
                  </div>
                  {feedback.comment && (
                    <p className="text-sm text-text-secondary line-clamp-2">
                      &quot;{feedback.comment}&quot;
                    </p>
                  )}
                  {feedback.customerName && (
                    <p className="text-xs text-text-muted mt-1">
                      - {feedback.customerName}
                    </p>
                  )}
                  {feedback.rating <= 3 && !feedback.comment && (
                    <p className="text-xs text-accent italic">Low rating - no comment provided</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const CustomerFeedbackChart = memo(CustomerFeedbackChartComponent);

"use client";

import { formatRelativeTime, formatPhoneNumber } from "@/lib/utils";
import { cn } from "@/lib/utils";
import {
  PhoneMissed,
  MessageSquare,
  CheckCircle,
  AlertCircle,
  MousePointer,
} from "lucide-react";

export interface ActivityItem {
  id: string;
  type: "missed_call" | "sms_received" | "order_completed" | "link_clicked" | "escalation";
  description: string;
  phone?: string;
  customerName?: string;
  timestamp: string;
}

const iconMap = {
  missed_call: PhoneMissed,
  sms_received: MessageSquare,
  order_completed: CheckCircle,
  link_clicked: MousePointer,
  escalation: AlertCircle,
};

const colorMap = {
  missed_call: "text-accent",
  sms_received: "text-primary",
  order_completed: "text-success",
  link_clicked: "text-primary",
  escalation: "text-error",
};

interface ActivityFeedProps {
  activities: ActivityItem[];
}

export function ActivityFeed({ activities }: ActivityFeedProps) {
  if (activities.length === 0) {
    return (
      <div className="card">
        <h3 className="text-lg font-semibold text-text-primary mb-4">
          Recent Activity
        </h3>
        <div className="text-center py-8">
          <p className="text-text-muted">No recent activity</p>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="text-lg font-semibold text-text-primary mb-4">
        Recent Activity
      </h3>
      <div className="space-y-4">
        {activities.map((activity) => {
          const Icon = iconMap[activity.type];
          const color = colorMap[activity.type];

          return (
            <div
              key={activity.id}
              className="flex items-start gap-3 p-3 rounded-xl bg-surface-light/50 hover:bg-surface-light transition-colors"
            >
              <div
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center bg-background",
                  color
                )}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-text-primary">
                  {activity.description}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  {activity.phone && (
                    <span className="text-xs text-text-muted">
                      {formatPhoneNumber(activity.phone)}
                    </span>
                  )}
                  {activity.customerName && (
                    <span className="text-xs text-text-secondary font-medium">
                      {activity.customerName}
                    </span>
                  )}
                </div>
              </div>
              <span className="text-xs text-text-muted whitespace-nowrap">
                {formatRelativeTime(activity.timestamp)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { Facebook, Instagram, MessageCircle, Clock, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface SocialChannelStats {
  isConnected: boolean;
  pageId: string | null;
  totalConversations: number;
  lastMessageAt: string | null;
}

interface SocialConnectionStatusProps {
  facebook: SocialChannelStats;
  instagram: SocialChannelStats;
}

function formatRelativeTime(dateString: string | null): string {
  if (!dateString) return "No messages yet";

  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ChannelCard({
  platform,
  stats,
}: {
  platform: "facebook" | "instagram";
  stats: SocialChannelStats;
}) {
  const isFacebook = platform === "facebook";
  const Icon = isFacebook ? Facebook : Instagram;
  const platformName = isFacebook ? "Facebook Messenger" : "Instagram DMs";
  const bgColor = isFacebook
    ? "bg-[#1877F2]"
    : "bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF]";

  return (
    <div className="bg-surface-light rounded-lg p-4">
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0",
            bgColor
          )}
        >
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium text-text-primary truncate">
              {platformName}
            </h4>
            {stats.isConnected ? (
              <span className="flex items-center gap-1 text-xs text-success">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Connected
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-text-muted">
                <XCircle className="w-3.5 h-3.5" />
                Not connected
              </span>
            )}
          </div>

          {stats.isConnected ? (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{stats.totalConversations} conversation{stats.totalConversations !== 1 ? "s" : ""}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-text-muted">
                <Clock className="w-3.5 h-3.5" />
                <span>Last message: {formatRelativeTime(stats.lastMessageAt)}</span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-text-muted">
              Connect in Settings to receive messages
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function SocialConnectionStatus({
  facebook,
  instagram,
}: SocialConnectionStatusProps) {
  const hasAnyConnection = facebook.isConnected || instagram.isConnected;
  const totalSocialConversations = facebook.totalConversations + instagram.totalConversations;

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-text-primary">Social Channels</h3>
        {hasAnyConnection && (
          <span className="text-xs text-text-muted">
            {totalSocialConversations} total conversation{totalSocialConversations !== 1 ? "s" : ""}
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <ChannelCard platform="facebook" stats={facebook} />
        <ChannelCard platform="instagram" stats={instagram} />
      </div>
    </div>
  );
}

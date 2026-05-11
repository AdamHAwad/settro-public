"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageChannel } from "@/lib/conversations";
import { MessageChannelIcon } from "./MessageChannelIcon";

interface ContactAvatarProps {
  name: string | null;
  profilePictureUrl: string | null;
  size?: "sm" | "md";
  channelBadge?: MessageChannel | null;
}

const sizeClasses = {
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
} as const;

const iconSizes = {
  sm: "w-4 h-4",
  md: "w-5 h-5",
} as const;

const badgeClasses = {
  sm: "h-[18px] w-[18px] -left-1 -top-1",
  md: "h-5 w-5 -left-1 -top-1",
} as const;

const badgeIconClasses = {
  sm: "h-[10px] w-[10px]",
  md: "h-3 w-3",
} as const;

const avatarColors = [
  "bg-primary/15 text-primary",
  "bg-accent/15 text-accent",
  "bg-success/15 text-success",
  "bg-[#06b6d4]/15 text-[#06b6d4]",
  "bg-[#ec4899]/15 text-[#ec4899]",
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name[0].toUpperCase();
}

function getColorFromName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return avatarColors[Math.abs(hash) % avatarColors.length];
}

export function ContactAvatar({
  name,
  profilePictureUrl,
  size = "sm",
  channelBadge = null,
}: ContactAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const base = cn(
    "rounded-full shrink-0 flex items-center justify-center font-medium ring-1 ring-border",
    sizeClasses[size]
  );

  let avatarContent: ReactNode;

  if (profilePictureUrl && !imgFailed) {
    avatarContent = (
      <img
        src={profilePictureUrl}
        alt={name || "Contact"}
        className={cn(base, "object-cover")}
        onError={() => setImgFailed(true)}
      />
    );
  } else if (name) {
    avatarContent = (
      <div className={cn(base, getColorFromName(name))}>
        {getInitials(name)}
      </div>
    );
  } else {
    avatarContent = (
      <div className={cn(base, "bg-surface-light text-text-muted")}>
        <User className={iconSizes[size]} />
      </div>
    );
  }

  return (
    <div className="relative inline-flex shrink-0">
      {avatarContent}
      {channelBadge && (
        <span
          className={cn(
            "absolute z-10 flex items-center justify-center rounded-full border border-border bg-surface shadow-sm",
            badgeClasses[size]
          )}
        >
          <MessageChannelIcon
            channel={channelBadge}
            className={badgeIconClasses[size]}
          />
        </span>
      )}
    </div>
  );
}

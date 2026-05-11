"use client";

import { cn } from "@/lib/utils";
import { MessageCircle, Instagram, Facebook } from "lucide-react";
import type { MessageChannel } from "@/lib/conversations";

const channelConfig: Record<
  MessageChannel,
  { icon: typeof MessageCircle; label: string; color: string }
> = {
  sms: { icon: MessageCircle, label: "SMS", color: "text-blue-500" },
  instagram: { icon: Instagram, label: "Instagram", color: "text-pink-500" },
  facebook: { icon: Facebook, label: "Facebook", color: "text-blue-600" },
};

interface MessageChannelIconProps {
  channel: MessageChannel | null;
  className?: string;
}

export function MessageChannelIcon({
  channel,
  className,
}: MessageChannelIconProps) {
  const config = channelConfig[channel || "sms"];
  const Icon = config.icon;

  return (
    <Icon
      className={cn("shrink-0", config.color, className)}
      aria-label={config.label}
    />
  );
}

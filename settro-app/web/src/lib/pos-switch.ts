import {
  POS_PROVIDER_LABELS,
  type SupportedPosProvider,
  isSupportedPosProvider,
} from "@/lib/pos-types";

export type PosSwitchStatus =
  | "awaiting_auth"
  | "syncing_target_menu"
  | "failed"
  | "completed"
  | "cancelled";

const BLOCKER_REASON_MESSAGES: Record<string, string> = {
  restaurant_not_found: "Restaurant not found.",
  invalid_target_provider: "The selected POS provider is not supported.",
  unsupported_current_provider: "This restaurant is not currently using a supported POS provider.",
  same_provider: "This restaurant is already connected to that POS provider.",
  active_orders: "Finish any in-progress orders or payment links before switching POS providers.",
  active_conversations: "Finish any active ordering conversations before switching POS providers.",
  menu_sync_in_progress: "Wait for the current menu sync to finish before switching POS providers.",
  switch_in_progress: "A POS switch is already in progress for this restaurant.",
};

export function isPosSwitchStatus(value: unknown): value is PosSwitchStatus {
  return (
    value === "awaiting_auth" ||
    value === "syncing_target_menu" ||
    value === "failed" ||
    value === "completed" ||
    value === "cancelled"
  );
}

export function isNonTerminalPosSwitchStatus(value: unknown): value is "awaiting_auth" | "syncing_target_menu" {
  return value === "awaiting_auth" || value === "syncing_target_menu";
}

export function getPosProviderLabel(value: unknown): string {
  return isSupportedPosProvider(value) ? POS_PROVIDER_LABELS[value] : "POS";
}

export function formatPosSwitchBlockerReason(reason: string): string {
  return BLOCKER_REASON_MESSAGES[reason] || "POS switching is blocked right now.";
}

export function formatPosSwitchStatusMessage(input: {
  status: PosSwitchStatus;
  fromProvider: SupportedPosProvider;
  toProvider: SupportedPosProvider;
  error?: string | null;
}): string {
  const fromLabel = getPosProviderLabel(input.fromProvider);
  const toLabel = getPosProviderLabel(input.toProvider);

  if (input.status === "awaiting_auth") {
    return `Complete the ${toLabel} connection to switch this restaurant from ${fromLabel}.`;
  }

  if (input.status === "syncing_target_menu") {
    return `${toLabel} is connected. Settro is syncing the target menu before cutover.`;
  }

  if (input.status === "completed") {
    return `POS provider switched from ${fromLabel} to ${toLabel}.`;
  }

  if (input.status === "cancelled") {
    return `POS switch from ${fromLabel} to ${toLabel} was cancelled.`;
  }

  return input.error || `Failed to switch this restaurant from ${fromLabel} to ${toLabel}.`;
}

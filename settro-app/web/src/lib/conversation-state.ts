export const CONVERSATION_STATE_LABELS: Record<string, string> = {
  IDLE: "Completed",
  WAITING_MISSEDCALL_YN: "Awaiting Response",
  WAITING_GREETING_YN: "Awaiting Response",
  WAITING_REORDER_YN: "Awaiting Reorder Confirmation",
  WAITING_PICKUP_INTENT: "Awaiting Pickup Intent",
  WAITING_LINK_CLICK: "Awaiting Link Click",
  WAITING_NAME: "Awaiting Name",
  WAITING_DONE: "Awaiting Confirmation",
  WAITING_FULFILLMENT_CHOICE: "Awaiting Pickup or Delivery",
  WAITING_DELIVERY_ADDRESS: "Awaiting Delivery Address",
  WAITING_REORDER_CONFIRM: "Awaiting Reorder Confirmation",
  WAITING_ORDER_DETAILS: "Awaiting Order Details",
  WAITING_ORDER_CONFIRM: "Awaiting Order Confirmation",
  PROCESSING_ORDER: "Building Cart",
  WAITING_CART_CONFIRM: "Awaiting Cart Confirmation",
  WAITING_MODIFICATION: "Awaiting Order Changes",
  WAITING_PAYMENT: "Awaiting Payment",
  PLACING_ORDER: "Placing Order",
};

export const CONVERSATION_STATE_BADGE_CLASSES: Record<string, string> = {
  IDLE: "badge-neutral",
  WAITING_MISSEDCALL_YN: "badge-warning",
  WAITING_GREETING_YN: "badge-warning",
  WAITING_REORDER_YN: "badge-warning",
  WAITING_PICKUP_INTENT: "badge-warning",
  WAITING_LINK_CLICK: "badge-primary",
  WAITING_NAME: "badge-primary",
  WAITING_DONE: "badge-success",
  WAITING_FULFILLMENT_CHOICE: "badge-warning",
  WAITING_DELIVERY_ADDRESS: "badge-warning",
  WAITING_REORDER_CONFIRM: "badge-warning",
  WAITING_ORDER_DETAILS: "badge-warning",
  WAITING_ORDER_CONFIRM: "badge-warning",
  PROCESSING_ORDER: "badge-primary",
  WAITING_CART_CONFIRM: "badge-warning",
  WAITING_MODIFICATION: "badge-warning",
  WAITING_PAYMENT: "badge-warning",
  PLACING_ORDER: "badge-primary",
};

export const CONVERSATION_STATES_FOR_FILTER: string[] = [
  "IDLE",
  "WAITING_MISSEDCALL_YN",
  "WAITING_GREETING_YN",
  "WAITING_REORDER_YN",
  "WAITING_PICKUP_INTENT",
  "WAITING_LINK_CLICK",
  "WAITING_NAME",
  "WAITING_DONE",
  "WAITING_FULFILLMENT_CHOICE",
  "WAITING_DELIVERY_ADDRESS",
  "WAITING_REORDER_CONFIRM",
  "WAITING_ORDER_DETAILS",
  "WAITING_ORDER_CONFIRM",
  "PROCESSING_ORDER",
  "WAITING_CART_CONFIRM",
  "WAITING_MODIFICATION",
  "WAITING_PAYMENT",
  "PLACING_ORDER",
];

function toTitleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => (part === "yn" ? "YN" : `${part[0]?.toUpperCase() || ""}${part.slice(1)}`))
    .join(" ");
}

export function getConversationStateLabel(state: string): string {
  if (!state) return "Unknown";
  const knownLabel = CONVERSATION_STATE_LABELS[state];
  if (knownLabel) return knownLabel;
  if (state.startsWith("WAITING_")) {
    return `Awaiting ${toTitleCase(state.replace(/^WAITING_/, ""))}`;
  }
  return toTitleCase(state);
}

export function getConversationStateBadgeClass(state: string): string {
  if (!state) return "badge-neutral";
  return (
    CONVERSATION_STATE_BADGE_CLASSES[state] ||
    (state.startsWith("WAITING_") ? "badge-warning" : "badge-neutral")
  );
}

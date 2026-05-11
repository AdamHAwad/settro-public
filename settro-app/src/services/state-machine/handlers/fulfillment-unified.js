/**
 * Unified fulfillment and reorder state handlers.
 */
export function createFulfillmentUnifiedHandlers(deps) {
  const {
    handleFulfillmentChoiceResponseUnified,
    handleDeliveryAddressResponseUnified,
    handleReorderConfirmResponseUnified,
  } = deps;

  return {
    WAITING_FULFILLMENT_CHOICE: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleFulfillmentChoiceResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_DELIVERY_ADDRESS: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleDeliveryAddressResponseUnified(restaurant, contact, conversation, message, channelCtx),
    // Backward-compatibility alias: some environments may still use WAITING_REORDER_YN.
    WAITING_REORDER_YN: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleReorderConfirmResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_REORDER_CONFIRM: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleReorderConfirmResponseUnified(restaurant, contact, conversation, message, channelCtx),
  };
}

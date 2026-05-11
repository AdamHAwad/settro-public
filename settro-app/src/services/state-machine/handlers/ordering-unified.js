/**
 * Unified AI ordering flow state handlers.
 */
export function createOrderingUnifiedHandlers(deps) {
  const {
    handleOrderDetailsResponseUnified,
    handleCartConfirmResponseUnified,
    handleModificationResponseUnified,
    handleWaitingPaymentMessageUnified,
    handleAgentProcessingMessageUnified,
  } = deps;

  return {
    WAITING_ORDER_DETAILS: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleOrderDetailsResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_ORDER_CONFIRM: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleOrderDetailsResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_CART_CONFIRM: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleCartConfirmResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_MODIFICATION: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleModificationResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_PAYMENT: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleWaitingPaymentMessageUnified(restaurant, contact, conversation, message, channelCtx),
    PROCESSING_ORDER: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleAgentProcessingMessageUnified(restaurant, contact, conversation, message, channelCtx),
    PLACING_ORDER: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleAgentProcessingMessageUnified(restaurant, contact, conversation, message, channelCtx),
  };
}

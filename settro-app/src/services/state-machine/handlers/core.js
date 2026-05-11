/**
 * Core state handlers shared by SMS-style flows.
 */
export function createCoreSmsHandlers(deps) {
  const {
    handleYesNoResponse,
    handleGreetingResponseUnified,
    handlePickupIntentResponse,
    handleWaitingLinkMessage,
    handleNameResponse,
    handleDoneResponse,
  } = deps;

  return {
    WAITING_MISSEDCALL_YN: ({ restaurant, contact, conversation, message }) =>
      handleYesNoResponse(restaurant, contact, conversation, message, 'order'),
    WAITING_GREETING_YN: ({ restaurant, contact, conversation, message, channelCtx }) =>
      handleGreetingResponseUnified(restaurant, contact, conversation, message, channelCtx),
    WAITING_REORDER_YN: ({ restaurant, contact, conversation, message }) =>
      handleYesNoResponse(restaurant, contact, conversation, message, 'reorder'),
    WAITING_PICKUP_INTENT: ({ restaurant, contact, conversation, message }) =>
      handlePickupIntentResponse(restaurant, contact, conversation, message),
    WAITING_LINK_CLICK: ({ restaurant, contact, conversation, message }) =>
      handleWaitingLinkMessage(restaurant, contact, conversation, message),
    WAITING_NAME: ({ restaurant, contact, conversation, message }) =>
      handleNameResponse(restaurant, contact, conversation, message),
    WAITING_DONE: ({ restaurant, contact, conversation, message }) =>
      handleDoneResponse(restaurant, contact, conversation, message),
  };
}

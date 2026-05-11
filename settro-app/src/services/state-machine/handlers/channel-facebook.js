import { createFulfillmentUnifiedHandlers } from './fulfillment-unified.js';
import { createOrderingUnifiedHandlers } from './ordering-unified.js';

/**
 * Facebook/Instagram state handlers.
 */
export function createFacebookChannelHandlers(deps) {
  const {
    handleFacebookGreetingResponse,
    pageAccessToken,
    recipientPsid,
  } = deps;

  return {
    WAITING_MISSEDCALL_YN: ({ restaurant, contact, conversation, message }) =>
      handleFacebookGreetingResponse(
        restaurant,
        contact,
        conversation,
        message,
        pageAccessToken,
        recipientPsid
      ),
    WAITING_GREETING_YN: ({ restaurant, contact, conversation, message }) =>
      handleFacebookGreetingResponse(
        restaurant,
        contact,
        conversation,
        message,
        pageAccessToken,
        recipientPsid
      ),
    ...createFulfillmentUnifiedHandlers(deps),
    ...createOrderingUnifiedHandlers(deps),
  };
}

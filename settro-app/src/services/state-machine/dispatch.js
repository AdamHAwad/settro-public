import { createCoreSmsHandlers } from './handlers/core.js';
import { createFulfillmentUnifiedHandlers } from './handlers/fulfillment-unified.js';
import { createOrderingUnifiedHandlers } from './handlers/ordering-unified.js';
import { createFacebookChannelHandlers } from './handlers/channel-facebook.js';

/**
 * Build SMS state dispatch map.
 */
export function createSmsStateHandlers(deps) {
  return {
    ...createCoreSmsHandlers(deps),
    ...createFulfillmentUnifiedHandlers(deps),
    ...createOrderingUnifiedHandlers(deps),
  };
}

/**
 * Build Facebook/Instagram state dispatch map.
 */
export function createFacebookStateHandlers(deps) {
  return createFacebookChannelHandlers(deps);
}

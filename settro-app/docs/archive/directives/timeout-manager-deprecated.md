# Directive: Timeout Manager (Deprecated)

## Status
Automatic conversation timeout handling is deprecated.

Settro no longer auto-closes active conversations because a reply took too long.
`state_expires_at` remains in the schema for backward compatibility, but normal
conversation transitions do not populate it implicitly.

## Active Timeout Behavior
The only timeout flow that remains active is payment-link expiration.

Payment-link expiry is handled with a delayed BullMQ job:

1. `generatePaymentUrl()` creates a payment token and expiry timestamp.
2. The API schedules a delayed `payment_link_expiration` job keyed by order id
   and payment token.
3. When the job fires, the order is reloaded and no-ops unless the same token is
   still active and the order is still `payment_pending`.
4. On a true expiry, Settro:
   - cancels the order,
   - sets `error_code = 'payment_link_expired'`,
   - clears the active payment token,
   - stores `contacts.last_expired_payment_order_id`,
   - sends the customer a deterministic closure message,
   - transitions the conversation to `IDLE`.

## Post-Expiry Recovery
If the customer messages again after payment expiry, the next inbound turn checks
`contacts.last_expired_payment_order_id` before generic intent classification.

- Clear rebuild intent: rebuild the expired unpaid order through the current cart
  confirmation flow.
- Clear fresh-start intent: start a new order.
- Ambiguous reply: offer both options and wait for an explicit choice.

Expired payment recovery always recomputes the cart and issues a new payment
link. It never reuses the old total or old token.

## Compatibility Note
The legacy timeout worker entrypoint has been removed from runtime scripts and
deploy configuration. A deprecated `handleTimeout()` export remains in the state
machine only as a compatibility backstop for any out-of-tree caller that may
still import it.

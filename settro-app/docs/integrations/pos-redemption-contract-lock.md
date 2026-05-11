# POS Redemption Contract Lock

Last refreshed (UTC): `2026-02-26T08:02:09Z`
Purpose: lock implementation/test assumptions to current official Square/Clover docs before editing order/payment/redemption code.

## Mandatory execution rule
- Re-read these docs at execution start and again before changing POS client payloads.
- If a contract below diverges from docs, block implementation and update this file + code/tests together.

## Sources
- Square Calculate Order: https://developer.squareup.com/reference/square/orders-api/calculate-order
- Square Create Order: https://developer.squareup.com/reference/square/orders-api/create-order
- Square Create Payment: https://developer.squareup.com/reference/square/payments-api/create-payment
- Clover API Reference: https://docs.clover.com/dev/reference
- Clover Checkout Atomic Order: https://docs.clover.com/dev/reference/ordercheckoutatomicorder
- Clover Create Atomic Order Guide: https://docs.clover.com/dev/docs/create-an-atomic-order
- Clover Pay for Order: https://docs.clover.com/dev/reference/postordersidpay
- Clover Accept Payments and Tips: https://docs.clover.com/dev/docs/ecommerce-accepting-payments

## Square contract snapshot
- Base path: `POST /v2/orders/calculate`, `POST /v2/orders`, `POST /v2/payments`.
- Auth headers: `Authorization: Bearer <token>`, `Content-Type: application/json`, `Square-Version`.
- Calculate/Create order payloads use `order` object with `location_id`, `line_items`, optional `discounts`.
- Discount fields used by this code path:
- `discounts[].name`
- `discounts[].scope` (`ORDER`/`LINE_ITEM`)
- `discounts[].percentage` for percent discount
- `discounts[].amount_money` for fixed amount discount
- Create order idempotency: `idempotency_key` required (max length 192).
- Create payment required fields: `source_id`, `idempotency_key`.
- Payment linkage fields used: `order_id`, `location_id`, `reference_id`, `tip_money`, `buyer_phone_number`, `buyer_email_address`.

## Clover contract snapshot
- Platform base URL:
- Sandbox `https://apisandbox.dev.clover.com`
- Production `https://api.clover.com`
- Ecommerce base URL:
- Sandbox `https://scl-sandbox.dev.clover.com`
- Production `https://scl.clover.com`
- Atomic flow endpoints:
- `POST /v3/merchants/{mId}/atomic_order/checkouts`
- `POST /v3/merchants/{mId}/atomic_order/orders`
- Pay endpoint:
- `POST /v1/orders/{orderId}/pay`
- Auth headers:
- `Authorization: Bearer <token>`
- `Content-Type: application/json`
- `Accept: application/json`
- `x-forwarded-for: <client_ip>` (required by pay/charge flows per docs)
- Pay endpoint request contract:
- `source` or `customer` required
- `ecomind` default/expected for ecommerce flows
- Tip field: `tip_amount` (cents)
- Amount field: `amount` (cents)
- Use idempotency key header for ecommerce charge/pay retry safety (`idempotency-key`/`Idempotency-Key`).
- Atomic order discounts supported in payloads as discount objects with name/amount (negative cents for reductions in Clover examples).

## Implementation lock items
- Square and Clover discount payload builders must map:
- `percent_off`, `amount_off`, `free_item`, `free_drink`
- Redemption finalize/release must be wired to payment success/failure paths.
- Tests must validate payload contracts and required headers/fields (`x-forwarded-for`, source/customer, idempotency).

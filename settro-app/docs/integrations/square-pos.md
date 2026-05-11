# Square POS Integration (Direct API)

This document is the source of truth for Settro's Square integration: OAuth connection, menu sync, order matching, cart confirmation, modifications, and payment processing.

## Overview

Square is Settro's first **direct POS API** integration (no browser automation). The integration supports:

- OAuth connection during onboarding (Square merchant authorizes Settro)
- Menu sync via Square Catalog API (plus inventory-based out-of-stock)
- AI order matching against the cached Square menu
- Cart confirmation using Square Orders `calculate` (taxes/discounts auto-applied)
- Modifications (CHANGE) by re-normalizing the cart and re-calculating totals
- Payment via Square Web Payments SDK + Square Payments API

Square restaurants are identified by:

- `restaurants.ordering_site_type = 'square'`
- `restaurants.ordering_site_config.square_location_id` present

## Key Code Entry Points

Backend (Node/Express):

- `src/index.js` mounts Square routes at `POST /api/square/*`
- `src/routes/square.js`
  - `POST /api/square/menu-sync`
  - `POST /api/square/process-payment`

Backend services:

- `src/services/square-client.js` token refresh + `SquareClient` construction
- `src/services/square-menu-sync.js` Catalog + Inventory -> Settro `menu_data`
- `src/services/square-order-client.js` `orders.calculate` + `orders.create`
- `src/services/square-payment-client.js` `payments.create` + best-effort `orders.pay`

Frontend (Next.js 14):

- `web/src/app/api/square/connect/route.ts` OAuth redirect (Square authorize URL)
- `web/src/app/api/square/callback/route.ts` OAuth callback + token exchange + persist config
- `web/src/app/api/menu/scrape/route.ts` menu sync trigger (Square/Clover backend sync)
- `web/src/app/api/menu/callback/route.ts` persist `menu_data` to `restaurant_menu_cache`
- `web/src/app/api/pay/[token]/route.ts` payment API (Square nonce flow)
- `web/src/app/pay/[token]/page.tsx` Square Web Payments UI (embedded card form)

State machine (behavior differences for instant/API POS):

- `src/services/state-machine.js`
  - instant POS skips YES/CHANGE pre-confirmation
  - Square modifications rebuild the cart via POS APIs

## Environment Variables

Backend (`.env`):

```env
SQUARE_APP_ID=sq0idp-...
SQUARE_APP_SECRET=sq0csp-...
SQUARE_ENVIRONMENT=sandbox  # or 'production'
```

Frontend (`web/` runtime env, available to Next.js server and client):

```env
# Exposed to the browser to initialize Square Web Payments SDK.
NEXT_PUBLIC_SQUARE_APP_ID=sq0idp-...
```

Notes:

- `SQUARE_ENVIRONMENT=sandbox` uses Square sandbox auth + `https://sandbox.web.squarecdn.com/v1/square.js`.
- `SQUARE_ENVIRONMENT=production` uses production auth + `https://web.squarecdn.com/v1/square.js`.
- The payment page reads `NEXT_PUBLIC_SQUARE_APP_ID`; it does not read `SQUARE_APP_ID` on the client.

## Database Storage

Restaurant connection:

- `restaurants.ordering_site_type`: `'square'`
- `restaurants.ordering_url`: `NULL` (Square does not need an ordering URL)
- `restaurants.ordering_site_config` JSONB:
  - `square_location_id`
  - `square_merchant_id`
  - `square_access_token`
  - `square_refresh_token`
  - `square_token_expires_at`

Menu cache:

- `restaurant_menu_cache` uses `pos_type='square'` for Square menus.
- `menu_data` must match the shape the hosted menu expects.

Orders:

- `orders.normalized_items` stores structured items enriched with Square IDs
- `orders.pos_confirmation` stores the Square order ID after creation (created at payment time)
- `orders.payment_processed` and `orders.payment_processed_at` gate idempotency and retries

Relevant migrations:

- `supabase/migrations/20260208090000_square_direct_integration.sql` (allows `ordering_site_type='square'`)
- `supabase/migrations/20260208051411_orders_normalized_items_and_payment_processed.sql` (required by Square flows)

## OAuth Connection Flow

1. User clicks "Connect Square" in onboarding or Settings.
2. Next.js redirects to Square authorize URL:
   - `web/src/app/api/square/connect/route.ts`
   - Scopes:
     - `ITEMS_READ`
     - `ORDERS_WRITE`
     - `PAYMENTS_WRITE`
     - `INVENTORY_READ`
     - `MERCHANT_PROFILE_READ`
   - `state` is the `restaurantId`.
   - `redirect_uri` is `${getAppBaseUrl()}/api/square/callback` and must match the Square Developer Dashboard redirect URL.
3. Square redirects back to:
   - `web/src/app/api/square/callback/route.ts`
4. Callback exchanges `code` for tokens using Square SDK `oAuth.obtainToken({ grantType: 'authorization_code', redirectUri })`.
5. Callback fetches Square locations and stores the first location ID as `square_location_id`.
6. Restaurant record is updated:
   - `ordering_site_type='square'`
   - `ordering_url=NULL`
   - `ordering_site_config` merged with the Square fields above
   - `onboarding_step=2`
7. Callback triggers menu sync asynchronously by calling `POST /api/menu/scrape` with `{ restaurantId }`.

## Menu Sync Flow (Catalog + Inventory)

Square menu sync is initiated via:

- `web/src/app/api/menu/scrape/route.ts` (branches on `ordering_site_type`)

For Square:

1. Next initializes/updates `restaurant_menu_cache` for `pos_type='square'` to `scrape_status='in_progress'`.
2. Next calls backend `POST /api/square/menu-sync` with `{ restaurantId }`.
3. Backend:
   - `src/routes/square.js` calls `syncSquareMenu(restaurantId)`
   - `src/services/square-menu-sync.js` loads:
     - Catalog objects: `ITEM,MODIFIER_LIST,CATEGORY,IMAGE`
     - Inventory counts via `inventory.batchGetCounts` (batched by 100 IDs)
   - Transforms Square objects into Settro `menu_data`:
     - Items include `square_catalog_object_id` and a default `square_variation_id`
     - Variations become a required "Variation" modifier group when multiple variations exist
     - Modifier lists become modifier groups with `square_modifier_list_id` and option-level `square_modifier_id`
     - `out_of_stock=true` only when all variations are out-of-stock
4. Next receives the `menu_data` response and posts it to:
   - `web/src/app/api/menu/callback/route.ts` with `{ status: 'completed', menu_data, pos_type: 'square' }`
5. Callback route persists the menu into `restaurant_menu_cache` and updates counts/timestamps.

## Order Matching (Square Enrichment)

Square uses the same high-level matcher interface as Clover, but reads from cached menu and enriches normalized items with Square IDs.

Entry point:

- `src/services/order-matcher.js` `matchOrderToMenu({ restaurantId, orderText, ... })`

Square-specific behavior:

- Menu source:
  - reads `restaurant_menu_cache.menu_data` where `pos_type='square'`
- LLM prompt uses a flattened list of menu items built by `flattenSquareMenu(menuData)`:
  - includes modifier option names (for the LLM to choose from)
  - retains metadata maps for Square IDs
- After OpenRouter normalization:
  - `applySquareIdsToNormalizedItems(...)` attaches:
    - `square_catalog_object_id`
    - `square_variation_id` (can be overridden when a variation option was selected)
    - `square_modifiers[]` with `square_modifier_id` and `square_modifier_list_id`
  - `fillMissingRequiredSquareModifiers(...)` auto-fills required modifier groups when omitted:
    - prioritizes token overlap from the customer's message over "Regular/default"
  - `normalizeCountNamedItemQuantities(...)` fixes the common misread:
    - "3 tenders" + item name "3pc ..." should be quantity `1`, not `3`

Unit tests for these pure behaviors:

- `tests/unit/square-menu-sync.test.js`
- `tests/unit/square-order-matcher.test.js`

## Cart Confirmation (Square Orders `calculate`)

Square cart confirmation is computed without creating an order in Square.

Flow:

1. When a Square order starts, Settro does not spawn a browser automation agent.
2. `src/services/order-orchestrator.js` `_buildSquareCartAndNotify(orderId)`:
   - ensures `orders.normalized_items` exist (builds them on-demand if missing)
   - calls `src/services/square-order-client.js` `calculateSquareOrder()`:
     - uses `client.orders.calculate(...)`
     - sets `pricingOptions.autoApplyTaxes=true` and `autoApplyDiscounts=true`
   - builds a human-readable cart summary from the calculated totals
   - updates the DB to `cart_ready` and sends a single confirmation message:
     - "Reply OK to continue or CHANGE to modify."
3. For Square, the state machine skips the earlier YES/CHANGE pre-confirmation step:
   - `src/services/state-machine.js` uses `isInstantPos(restaurant)` to gate this behavior

## Modifications (CHANGE) for Square

Square modifications are handled server-side via POS APIs:

- `src/services/state-machine.js` `handleModificationResponseUnified(...)` (Square branch)

Steps:

1. Load the previous normalized items from `orders.modification_context.original_normalized_items`.
2. Load and flatten the Square menu cache (`pos_type='square'`).
3. Ask OpenRouter to return updated `normalized_items` given:
   - current structured items
   - the modification instruction
   - the Square menu list
4. Post-process:
   - attach Square IDs
   - fill required modifiers
   - normalize count-named quantities
5. Persist updated `orders.normalized_items`.
6. Rebuild the Square cart summary and re-send confirmation using:
   - `src/services/order-orchestrator.js` `rebuildSquareCartAndNotify(orderId)`

## Payment Flow (Square Web Payments SDK)

Square payments use tokenization. Settro does not collect PAN/CVV fields in its own form when the restaurant is Square.

Frontend:

1. Payment page `web/src/app/pay/[token]/page.tsx` calls `GET /api/pay/[token]` to fetch:
   - `ordering_site_type`
   - Square config `{ app_id, location_id, environment }`
2. If `ordering_site_type === 'square'`, the page:
   - loads Square Web Payments SDK (`square.js`)
   - attaches the embedded card form (`card.attach('#square-card-container')`)
   - tokenizes on submit (`card.tokenize()`) which returns `sourceId`
3. Page submits `POST /api/pay/[token]` with:
   - `sourceId`
   - `buyerEmailAddress`
   - optional `phone` (required for Instagram/Facebook channel orders)
   - optional `driver_tip_cents` for delivery

Server-side (Next.js):

- `web/src/app/api/pay/[token]/route.ts` (Square branch)
  - sets the conversation state to `PLACING_ORDER` (best-effort)
  - calls backend `POST /api/square/process-payment`

Backend (Express):

- `src/routes/square.js` `POST /api/square/process-payment`
  - loads order by `payment_token` (must be unexpired and `status='payment_pending'`)
  - creates the Square order only if missing:
    - `src/services/square-order-client.js` `createSquareOrder(...)`
    - stores Square order ID in `orders.pos_confirmation`
  - processes payment:
    - `src/services/square-payment-client.js` `processSquarePayment(...)`
      - `payments.create({ sourceId, orderId, locationId, idempotencyKey: pay_<orderId> })`
      - normalizes `buyerPhoneNumber` to E.164 (defaults `+1` for US 10-digit inputs)
      - treats `orders.pay` "already paid" as success (Square can consider it paid after `payments.create`)
  - consumes the payment token only after successful payment
  - marks the order completed and triggers customer notifications via `handleOrderCompleteCallback(...)`

## Operational Notes

- Menu auto-refresh is initiated via onboarding connect, Settings "Sync Menu", the web cron endpoint, and webhooks.
- Location selection currently picks the first Square location returned by `locations.list()`.
- `state` in Square OAuth is the `restaurantId`. If you tighten security, use a signed/HMAC state and verify it on callback.
- Square Orders require variation IDs:
  - normalized items must have `square_variation_id` populated for `catalogObjectId` in line items.

# Clover Review Temporary Hardening

This document explains the temporary hardening added for the Clover App Market
review flow after the original SET-31 implementation landed.

It is intentionally scoped to verified repository history and current source.
It does not speculate about future cleanup or redesign work.

## Scope

- Baseline implementation commit: `2cb735086059856b9bdd062ffd9ac024ba460885`
  (`SET-31: forward-port Clover review flow (#101)`)
- Mainline baseline merge used for this document: `f9eec4dfb180999ef1289a17bd0ba9b5258af23b`
  (`set-31: promote staging aaf1ad0 to main (#104)`)
- Hardening window covered here:
  `f9eec4dfb180999ef1289a17bd0ba9b5258af23b..origin/main`

## Why This Hardening Exists

SET-31 established the Clover-first reviewer path, but the real Clover App
Market review flow exposed several failure modes that the generic Settro auth,
signup, onboarding, and demo paths did not handle safely enough.

The hardening work after SET-31 exists to keep the reviewer on a Clover-first
path through:

- hosted WorkOS sign-in and sign-up redirects,
- first-time account creation without an existing restaurant membership,
- recovery from partial or broken marketplace signups,
- Clover OAuth callback completion,
- and the in-app reviewer demo that stands in for Instagram, Facebook, and SMS.

In practice, the temporary hardening does four things:

1. Preserves Clover launch context across redirects and route boundaries.
2. Prefers Clover continuation over generic register/subscribe fallbacks.
3. Adds reviewer-safe recovery paths for partially created accounts/restaurants.
4. Adds structured diagnostics and demo-path protections so reviewer attempts can
   be debugged from logs instead of guesswork.

## SET-31 Baseline

SET-31 introduced the first review-specific path and the base schema that the
later hardening built on. The baseline commit `2cb7350` added these primary
areas:

- reviewer-facing docs:
  - `docs/clover_dashboard_runbook.md`
  - `docs/clover_app_market_legal_handoff.md`
- Clover launch/auth/bootstrap path:
  - `web/src/app/clover/launch/page.tsx`
  - `web/src/app/auth/start/route.ts`
  - `web/src/app/auth/bootstrap/route.ts`
  - `web/src/lib/auth/workos-bootstrap.ts`
  - `web/src/lib/auth/workos-state-cookie.ts`
- marketplace restaurant helpers:
  - `web/src/lib/clover-marketplace.ts`
  - `web/src/lib/clover-marketplace-review.mjs`
  - `web/src/lib/restaurant-access.ts`
- reviewer demo path:
  - `web/src/app/(dashboard)/demo/page.tsx`
  - `web/src/app/(dashboard)/demo/DemoClient.tsx`
  - `web/src/app/api/demo/session/route.ts`
  - `src/routes/demo.js`
- review-specific schema/test baseline:
  - `supabase/migrations/20260318120000_clover_marketplace_review_hardening.sql`
  - `tests/unit/clover-review-hardening.test.js`
  - `tests/unit/demo-route-auth.test.js`

That baseline established the review flow. The sections below cover the
hardening added after it.

## Hardening Timeline After SET-31

The following table tracks the mainline hardening passes after
`f9eec4dfb180999ef1289a17bd0ba9b5258af23b`.

| Main merge | Promotion label | Verified change | Why it was added |
| --- | --- | --- | --- |
| `b0b0ae4` | `clover-register-submit-stuck` | Persist pending Clover launch state through hosted WorkOS auth, recover Clover launch context in bootstrap/register/register API, and prioritize Clover continuation before generic register fallback. | First-time Clover users had no restaurant membership yet. Losing Clover launch state sent submit flows back to generic `/register` instead of finishing the marketplace path. |
| `b837243` | `clover-register-still-stuck` | Surface WorkOS restaurant-routing query errors instead of masking them, and adopt a single generic signup placeholder into a Clover marketplace restaurant before support-blocking the user. | Some broken production states created generic placeholder restaurants. Retries needed a safe recovery path instead of manual support intervention by default. |
| `f9193fd` | `clover-reviewer-dashboard-path` | Change Clover auth recovery cookies to `SameSite=None` in production and keep the hosted auth round trip intact. | Clover marketplace launches leave `app.settro.net` for hosted WorkOS auth. `SameSite=Lax` could drop pending Clover launch context on the return trip. |
| `80fdaad` | `clover-reviewer-diagnostics` | Add shared Clover reviewer trace IDs and structured `[CloverReview]` events across launch, auth, bootstrap, middleware, and callback routing. | Reviewer attempts needed end-to-end Railway-visible traceability before additional behavioral fixes could be made safely. |
| `a050598` | `clover-review-launch-rescue` | Rescue raw Clover launch parameters in the proxy and reconstruct `cloverLaunchPath` in `/auth/start` when reviewers land on generic routes. | Some reviewer launches never reached the Clover-first route, so WorkOS auth started without Clover context. |
| `25fedbe` | `clover-launch-post-signup-context` | Recover Clover merchant/client context from nested WorkOS return state on the post-signup return to `/clover/launch`, and rebuild Clover callback state there. | After signup, the user could return to `/clover/launch` with only nested WorkOS state and then fail with missing merchant context. |
| `26c3009` | `clover-connect-loop-fix` | Stop launch-context rescue from applying to auth bridge routes. The current implementation explicitly exempts `/clover/auth` and `/auth/*`. | The earlier rescue logic could re-route the auth bridge back into Clover launch and create redirect loops. |
| `2f0dc29` | `clover-launch-post-signup-server-error` | Stop writing `timezone: null` in marketplace seed/adoption payloads, and backfill timezone from Clover merchant data during marketplace callback flows. | Marketplace restaurant inserts failed because `restaurants.timezone` is `NOT NULL` while earlier code wrote `null`. |
| `a0f37da` | `demo-ordering-parity-fixes` | Make demo reviewer messages render on the right, assistant replies on the left, show optimistic reviewer messages immediately, and keep demo parsing aligned with SMS/Facebook/Instagram payload shapes. | The review demo is the reviewer substitute for Instagram/Facebook setup, so its UI and message shape handling had to match live conversation behavior. |
| `6df586a` | `demo-yes-failure` | Reuse the optimistic demo message id as the stable send idempotency key and reconcile transient failures against persisted events before surfacing an error. | The backend could process a message successfully while the demo UI still showed a send failure, which also risked duplicate retries. |
| `4201780` | `demo-order-stall-logging` | Carry demo context into the outbound order path, allow demo SMS sends without a configured Twilio sender, fail loudly when outbound cart confirmation delivery fails, and add structured logs at the demo route, order orchestrator, channel router, and SMS layers. | The review demo could stall after the order text even though the shared ordering stack had already built the next step. The reviewer path needed credible delivery behavior and diagnosable logs. |

## Current End-to-End Flow

This section describes the current hardened flow as implemented today.

### 1. Clover launch entry

Primary entry point:

- `web/src/app/clover/launch/page.tsx`

Responsibilities:

- parse Clover launch parameters,
- generate or recover a shared Clover review trace id,
- log `launch_entry`,
- block early if Clover reports an error,
- require `merchant_id`,
- and choose the next step based on auth state and marketplace restaurant state.

If the reviewer is not authenticated, the launch page redirects to the auth
bridge:

- `/clover/auth?cloverLaunchPath=...`

If the reviewer is authenticated but lacks an external app identity, it
redirects to:

- `/auth/bootstrap?cloverLaunchPath=...`

If a restaurant still needs Clover authorization, the launch page redirects to:

- `/api/clover/connect`

If Clover already supplied an OAuth `code`, the launch page forwards directly
to:

- `/api/clover/callback`

### 2. Generic route rescue

Primary entry points:

- `web/src/proxy.ts`
- `web/src/lib/clover-launch-context.mjs`

Responsibilities:

- detect raw Clover launch context on generic `GET` requests,
- rebuild a normalized `/clover/launch?...` path,
- and redirect there before generic auth/register/subscribe gating runs.

This rescue is intentionally limited. The current code does **not** apply it to:

- `/clover/launch`
- `/api/clover/callback`
- `/clover/auth`
- `/auth/*`

That exemption is the loop-prevention hardening introduced after the first
rescue pass.

### 3. Clover auth bridge

Primary entry point:

- `web/src/app/clover/auth/page.tsx`

Responsibilities:

- keep the Clover launch path in progress,
- show explicit `Create account` and `Sign in` choices,
- redirect authenticated users with an external id back to the Clover launch,
- and redirect authenticated users without an external id to bootstrap.

This page exists because first-time Clover reviewers frequently do not already
have a Settro account or membership, and the generic auth entry points were not
safe enough for that path.

### 4. Hosted WorkOS auth start and cookie persistence

Primary entry points:

- `web/src/app/auth/start/route.ts`
- `web/src/lib/auth/workos-state-cookie.ts`

Responsibilities:

- normalize mode (`signin`, `signup`, `recovery`),
- resolve Clover launch state from either an explicit `cloverLaunchPath` or raw
  Clover launch parameters,
- persist the pending Clover launch cookie,
- persist the Clover review trace cookie,
- include Clover launch state in the WorkOS `state` payload,
- and log `auth_start_redirect`.

The cookie hardening here is review-specific and deliberate:

- in production, auth recovery cookies use `SameSite=None`,
- because hosted WorkOS auth is a cross-site round trip,
- and the Clover launch path must survive that round trip.

If `/auth/start` receives raw Clover launch parameters but still cannot recover
`cloverLaunchPath`, it logs:

- `auth_start_clover_context_missing`

### 5. WorkOS bootstrap after auth

Primary entry points:

- `web/src/app/auth/bootstrap/route.ts`
- `web/src/lib/auth/workos-bootstrap.ts`

Responsibilities:

- consume the stored WorkOS state cookie,
- consume the pending Clover launch cookie,
- merge any Clover launch state back into the resolved auth state,
- bootstrap or repair the canonical app user identity,
- create or reuse the restaurant relationship when needed,
- refresh the WorkOS session,
- load restaurant routing state,
- and decide whether to continue to Clover launch or fall back to generic flows.

The current bootstrap behavior prefers Clover continuation whenever
`cloverLaunchPath` is present. That is the core review-specific routing rule
that prevents first-time reviewers from falling into generic register or
subscribe decisions prematurely.

### 6. Marketplace restaurant resolution and placeholder adoption

Primary entry points:

- `web/src/lib/clover-marketplace.ts`
- `web/src/lib/clover-marketplace-review.mjs`

Responsibilities:

- find an existing restaurant by `clover_merchant_id`,
- load the user’s existing restaurant memberships,
- create a marketplace restaurant if no safe existing match exists,
- or adopt a single safe placeholder restaurant into a Clover marketplace
  restaurant.

The current marketplace seed creates a review-safe restaurant shape:

- `ordering_site_type: "clover"`
- `install_source: "clover_marketplace"`
- `subscription_plan: "minimal"`
- `subscription_status: "trial"`
- `trial_ends_at` one year out
- `ai_ordering_enabled: true`

The adoption path is intentionally conservative. A placeholder is only
adoptable if it still looks like the broken generic signup artifact:

- no `install_source`,
- no `clover_merchant_id`,
- `ordering_site_type` is empty or `square`,
- `subscription_status` is empty or `pending`,
- `onboarding_completed` is not `true`,
- and `ordering_site_config` is empty.

If the user already belongs to some other non-adoptable restaurant or the
merchant is linked elsewhere, the launch flow returns a support blocker instead
of guessing.

### 7. Clover callback finalization

Primary entry points:

- `web/src/app/api/clover/callback/route.ts`
- `web/src/lib/clover-marketplace-timezone.mjs`

Responsibilities:

- complete Clover OAuth,
- update restaurant fields from Clover merchant data,
- and replace provisional marketplace defaults with Clover-derived data when the
  flow is `marketplace_launch`.

The timezone hardening is specifically review-related because the marketplace
seed/adoption path stopped writing `timezone: null`, then the callback path took
over as the source of truth for the merchant timezone once Clover data was
available.

### 8. Reviewer demo path

Primary entry points:

- `web/src/app/(dashboard)/demo/DemoClient.tsx`
- `web/src/lib/demo-chat.mjs`
- `web/src/app/api/demo/session/route.ts`
- `src/routes/demo.js`
- `src/services/order-orchestrator.js`
- `src/services/customer-messaging.js`
- `src/services/state-machine/channel-send.js`
- `src/services/sms.js`

Responsibilities:

- expose an in-dashboard reviewer demo instead of requiring Instagram or
  Facebook setup,
- render reviewer messages and assistant replies with the same left/right split
  as live conversations,
- submit optimistic reviewer messages immediately,
- forward a stable idempotency key into the backend,
- reconcile transient failures against persisted events,
- and run the order path through the same backend state machine and order
  orchestration flow used by the live channels.

The important review-specific behavior here is not a separate fake ordering
engine. The demo reuses the shared ordering stack, but it adds reviewer-safe
behavior where the live channels depend on external senders:

- demo sends can simulate SMS delivery without a configured Twilio sender,
- cart-confirmation delivery failures now fail explicitly instead of silently
  advancing state,
- and the route plus backend stack emit structured logs so a stuck reviewer demo
  can be diagnosed from backend logs.

## Temporary Review-Specific Behaviors

The following behavior exists specifically to harden the Clover review path and
should be treated as temporary review-flow accommodation, not generic product
architecture:

- proxy rescue of raw Clover launch parameters into `/clover/launch`
- explicit `/clover/auth` bridge for first-time reviewer auth choice
- pending Clover launch cookies that survive a cross-site WorkOS round trip
- preference for Clover continuation over generic register/subscribe routing
- placeholder restaurant adoption for the specific broken generic-signup case
- provisional marketplace restaurant defaults that are later overwritten by
  Clover merchant data
- broad `[CloverReview]` trace logging across the auth and callback path
- demo-specific send reconciliation, SMS simulation, and delivery diagnostics

After the March 21 regression fix, the proxy rescue remains intentionally
Clover-specific. Generic OAuth-shaped `code` and `state` params by themselves
must not trigger rescue, which prevents non-Clover callbacks such as
`/api/square/callback` from being rewritten into `/clover/launch`.

## Diagnostic Logging Added During Hardening

### Clover review trace

Primary entry points:

- `web/src/lib/clover-review-logging.ts`
- `web/src/lib/clover-review-trace.ts`

The current launch split is:

- Clover App Market / Merchant Dashboard entry goes to `/clover/launch`
- Clover OAuth token exchange finishes at `/api/clover/callback`
- existing signed Settro Clover connect state now wins before reviewer-only
  marketplace resolution

The Clover review path uses a shared trace id, carried as:

- query param: `cloverTrace`
- state field: `cloverTraceId`
- cookie-backed recovery where needed

Structured events are logged as:

- `[CloverReview] { event: ... }`

Representative events in the current path include:

- `launch_entry`
- `launch_redirect_auth_gate`
- `auth_gate_entry`
- `auth_start_redirect`
- `auth_start_clover_context_missing`
- `auth_bootstrap_entry`
- `workos_routing_state_loaded`
- `workos_bootstrap_redirect_decision`
- `proxy_clover_launch_rescue_redirect`
- `proxy_access_decision`

These logs were added so one live Railway trace can explain why a reviewer was
sent to dashboard, register, subscribe, connect, or a blocker.

### Demo-path structured logs

Primary entry points:

- `src/routes/demo.js`
- `src/services/order-orchestrator.js`
- `src/services/customer-messaging.js`
- `src/services/state-machine/channel-send.js`
- `src/services/sms.js`

The demo hardening added logs at these boundaries:

- incoming demo message receipt,
- order-orchestrator cart-ready and failure paths,
- outbound customer message attempts and failures,
- channel routing decisions,
- and simulated SMS sends.

Those logs exist so a stuck reviewer demo can be debugged from the backend trace
without assuming the failure was frontend-only.

## Current Validation Coverage

The review-flow hardening is currently covered by these focused test files:

- `tests/unit/clover-auth-state-recovery.test.js`
- `tests/unit/clover-launch-context-rescue.test.js`
- `tests/unit/clover-marketplace-auth-gate.test.js`
- `tests/unit/clover-marketplace-timezone-backfill.test.js`
- `tests/unit/clover-review-hardening.test.js`
- `tests/unit/clover-review-logging.test.js`
- `tests/unit/demo-chat-reviewer-parity.test.js`
- `tests/unit/demo-route-auth.test.js`
- `tests/unit/demo-order-diagnostics.test.js`
- `tests/unit/customer-messaging.test.js`

These tests are the regression record for the hardening passes above.

## Current Source-of-Truth Files

### Reviewer launch and auth routing

- `web/src/proxy.ts`
- `web/src/lib/clover-launch-context.mjs`
- `web/src/app/clover/launch/page.tsx`
- `web/src/app/clover/auth/page.tsx`
- `web/src/app/auth/start/route.ts`
- `web/src/app/auth/bootstrap/route.ts`
- `web/src/lib/auth/workos-state-cookie.ts`
- `web/src/lib/auth/workos-bootstrap.ts`
- `web/src/lib/clover-auth-paths.ts`
- `web/src/lib/clover-review-logging.ts`
- `web/src/lib/clover-review-trace.ts`

### Marketplace restaurant creation and callback hardening

- `web/src/lib/clover-marketplace.ts`
- `web/src/lib/clover-marketplace-review.mjs`
- `web/src/lib/clover-marketplace-timezone.mjs`
- `web/src/app/api/clover/callback/route.ts`
- `web/src/app/api/clover/connect/route.ts`

### Reviewer demo hardening

- `web/src/app/(dashboard)/demo/DemoClient.tsx`
- `web/src/lib/demo-chat.mjs`
- `web/src/app/api/demo/session/route.ts`
- `src/routes/demo.js`
- `src/services/order-orchestrator.js`
- `src/services/order-orchestrator/repository.js`
- `src/services/customer-messaging.js`
- `src/services/state-machine/channel-send.js`
- `src/services/sms.js`

## Related Docs

- `docs/clover_dashboard_runbook.md`
  - operational dashboard settings required after deploy, including:
    - Site URL: `https://app.settro.net/clover/launch`
    - Alternate Launch Path: `/clover/launch`
- `docs/clover_app_market_legal_handoff.md`
  - listing/legal alignment for the reviewer-facing path
  - confirms that reviewers launch from Clover and validate ordering through the
    in-app `Demo` tab instead of Instagram or Facebook setup

## Maintenance Note

This document is meant to answer two questions precisely:

1. what review-specific hardening exists today, and
2. why it was added after SET-31.

If the review flow changes again, update this file from:

- the mainline merge history after `f9eec4d`,
- the current source files listed above,
- and the current regression tests.

# Meta Integration Refactoring Plan

Baseline plan captured for `SET-30` on 2026-03-17 against repo state `074a83b`.

## Executive Summary

- Goal: refactor the current Instagram/Facebook integration into clearer, smaller, behavior-preserving modules without changing external behavior unless a step explicitly targets a confirmed inconsistency or unsafe implementation.
- Confirmed from code: the current implementation spans Next.js webhook ingress, OAuth/connect flows, backend queueing, backend webhook processing, outbound messaging, studio publishing, and Meta data-deletion handling.
- Highest-value refactor seam: separate Meta identity, token, and account-resolution concerns from transport and webhook handling. The current code mixes Instagram Login semantics, Facebook Page semantics, and fallback heuristics across multiple layers.
- Highest-risk area: Instagram account identity handling. Official docs distinguish Instagram app-scoped user ID from Instagram professional account ID, but the current callback flow stores and names these inconsistently and compensates with webhook-time heuristics.
- Safe strategy: first lock current behavior with characterization tests, then extract pure helpers and adapters, then isolate heuristics, then deduplicate ingress and dispatch layers, and only then touch legacy or unsupported behavior.

## Verified Documentation Basis

### Official docs consulted

- https://developers.facebook.com/docs/instagram-platform/overview
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api
- https://developers.facebook.com/docs/instagram-platform/content-publishing
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram
- https://developers.facebook.com/docs/messenger-platform/webhooks#subscribe-to-meta-webhooks
- https://developers.facebook.com/docs/messenger-platform/webhooks#validate-payloads
- https://developers.facebook.com/docs/messenger-platform/reference/send-api
- https://developers.facebook.com/docs/messenger-platform/instagram
- https://developers.facebook.com/docs/messenger-platform/instagram/features/webhook
- https://developers.facebook.com/docs/graph-api/reference/page/subscribed_apps
- https://developers.facebook.com/docs/graph-api/reference/app/subscriptions
- https://developers.facebook.com/docs/graph-api/reference/debug_token
- https://developers.facebook.com/docs/pages-api/manage-pages
- https://developers.facebook.com/docs/video-api/guides/reels-publishing
- https://developers.facebook.com/docs/reference/login/signed-request
- https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow#data-deletion

### Confirmed takeaways that affect the refactor

- For Instagram Login, `GET /me` returns `id` as the app-scoped ID and `user_id` as the Instagram professional account ID used in webhook notifications.
- Instagram Login token exchange uses `api.instagram.com/oauth/access_token` and long-lived token exchange uses `graph.instagram.com/access_token`.
- Instagram messaging with Instagram Login uses `graph.instagram.com` and supports `messages`, `messaging_seen`, `messaging_postbacks`, `messaging_referrals`, `messaging_optins`, and `messaging_reactions`.
- Instagram webhook enablement is done with `POST /me/subscribed_apps`; app-level `/app/subscriptions` does not support Instagram webhook configuration and Meta directs Instagram webhook setup to the App Dashboard.
- Facebook Page messaging uses `/{PAGE_ID}/messages` with Page access tokens and Page-level `subscribed_apps`.
- Next.js App Router Route Handlers are the correct server entrypoint model for the current `route.ts` webhook handlers.
- Supabase SSR guidance recommends `createServerClient` with explicit cookie handling for server-side Next.js routes.

### Inferred from code plus docs

- The codebase is trying to support both native Instagram Login messaging and publishing plus Facebook-Page-linked fallback behavior for Instagram.
- The codebase uses `instagram_business_account_id` as a compensating field because stored `instagram_account_id` is not reliably the webhook-facing professional account ID.

### Documentation-sensitive gaps still open

- `debug_token.data.profile_id` is used as an Instagram ID discovery heuristic, but official docs do not describe it as a canonical Instagram professional-account lookup for this flow.
- Meta warns about escaped-unicode nuances in webhook signature validation; current raw-body hashing may be correct in practice but is not fully characterized by existing tests.

## Current-State Inventory

### Connect, auth, and configuration surface

- `web/src/lib/meta-app-config.ts`: central Meta env credential resolution and secret fallback.
- `web/src/lib/facebook-connection.js`: Facebook page inventory, permissions readback, page subscription, and connection readback helpers.
- `web/src/lib/facebook-pending-connect.js`: encrypted cookie state for the multi-page Facebook connect flow.
- `web/src/app/api/social/facebook/connect/route.ts`
- `web/src/app/api/social/facebook/callback/route.ts`
- `web/src/app/api/social/facebook/select-page/route.ts`
- `web/src/app/api/social/facebook/readback/route.ts`
- `web/src/app/api/social/facebook/disconnect/route.ts`
- `web/src/app/api/social/instagram/connect/route.ts`
- `web/src/app/api/social/instagram/callback/route.ts`
- `web/src/app/api/social/instagram/disconnect/route.ts`

### Webhook ingress and shared helpers

- `web/src/app/api/webhooks/facebook/route.ts`: Facebook GET verification, POST signature validation, restaurant/contact/conversation resolution, event persistence, and backend forwarding.
- `web/src/app/api/webhooks/instagram/route.ts`: Instagram GET verification, POST signature validation, restaurant resolution via multiple heuristics, event reservation, backend forwarding, and cross-environment forwarding.
- `web/src/app/api/webhooks/_shared/signature.ts`
- `web/src/app/api/webhooks/_shared/forwarding.ts`
- `web/src/app/api/webhooks/_shared/conversation.ts`
- `web/src/app/api/webhooks/_shared/supabase-admin.ts`

### Backend queueing and processing

- `src/routes/facebook.js` and `src/routes/instagram.js`: internal authenticated webhook-processing endpoints that enqueue jobs.
- `src/lib/webhook-queue.js`: BullMQ retry, backoff, dead-letter, and replay plumbing.
- `src/lib/webhook-handlers.js`: queue workers, restaurant/contact loading, and state-machine handoff.
- `src/routes/webhook-admin.js` and `web/src/app/admin/webhooks/page.tsx`: operational repair surface.

### Outbound messaging and social delivery

- `src/services/facebook-messenger.js`: Facebook Page Send API wrapper.
- `src/services/instagram-dm.js`: Instagram Login DM API wrapper.
- `src/services/state-machine.js`
- `src/services/state-machine/channel-context.js`
- `src/services/state-machine/channel-send.js`
- `src/services/customer-messaging.js`
- `src/services/feedback.js`
- `src/services/campaign-service.js`

### Studio publishing

- `src/services/social-publishers/instagram-publisher.js`
- `src/services/social-publishers/facebook-publisher.js`
- `src/services/social-publishers/index.js`
- `web/src/app/api/studio/projects/[id]/publish/route.ts`
- `web/src/app/api/studio/_shared.ts`

### Data deletion and privacy

- `web/src/app/api/meta/data-deletion/route.ts`
- `web/src/lib/meta-data-deletion.ts`
- `src/routes/privacy.js`
- `src/services/meta-data-deletion.js`

### Schema, docs, and tests

- `supabase/migrations/20260121185047_instagram_webhook_integration.sql`
- `supabase/migrations/20260127063755_add_instagram_business_account_id.sql`
- `supabase/migrations/20260127060619_add_instagram_access_token_column.sql`
- `supabase/migrations/20260121192907_add_facebook_support.sql`
- `docs/setup/FACEBOOK_MESSENGER_SETUP.md`
- `docs/integrations/meta-data-deletion-callback.md`
- Targeted Meta baseline already verified separately: Facebook webhooks, Instagram webhooks, connect flows, DM/send flows, publishers, and data deletion passed `128/128`.

## Architecture Map

### Entry points

- Webhook ingress starts in Next.js Route Handlers for Facebook and Instagram.
- OAuth and connect flows start in the Next.js social routes.
- Internal processing starts in Express routes for `/facebook/process-message`, `/instagram/process-message`, and `/privacy/process-meta-deletion`.

### Data and token flow

- Facebook connect stores Page ID, Page access token, Page name, and Facebook OAuth user ID on the restaurant record.
- Instagram connect stores an Instagram token plus multiple IDs with inconsistent naming, then attempts webhook subscription and compensating ID discovery.
- Inbound Facebook resolves by Page ID.
- Inbound Instagram resolves by direct account match, business-account fallback, sender history, Page linkage, or token probes.
- Outbound Instagram currently prefers the native Instagram DM token in the state-machine send path and falls back to the Facebook Page token on auth or permission failure. Other services duplicate similar logic.

### Error and retry behavior

- Next.js ingress returns quickly after verification, persistence, and forwarding.
- Backend processing is retried through BullMQ with exponential backoff, dead-letter handling, and replay tooling.
- Publisher code polls Meta publish or container state and maps Meta API failures into app-level errors.

### Webhook and sync behavior

- Facebook and Instagram ingress both create or update contacts and conversations before backend forwarding.
- Instagram webhook handling includes self-healing and backfill logic that mutates restaurant metadata when it can infer a better account binding.
- Facebook connect explicitly subscribes Pages.
- Instagram connect explicitly subscribes the `/me` node and also attempts unsupported app-level subscription repair.

### User-facing surfaces

- Settings UI exposes Meta connect, disconnect, and readback.
- Studio publish API uses stored Meta connections to publish reels.
- Admin webhook UI exposes failed jobs and manual replay.

## Refactoring Opportunities

### 1. Mixed Instagram identity semantics

- Risk: high.
- Smell: inconsistent naming and leaky abstraction.
- Evidence: `web/src/app/api/social/instagram/callback/route.ts` stores `id`, names fields as account and business-account IDs, and later webhook ingress compensates with `instagram_business_account_id`.
- Why it matters: this is the root cause of downstream heuristics and makes the system hard to reason about safely.
- Affected files: Instagram callback route, Instagram webhook route, state-machine channel context, relevant migrations, and studio connection checks.

### 2. Unsupported Instagram app-subscription repair path

- Risk: high.
- Smell: unsafe implementation against current official docs.
- Evidence: `web/src/app/api/social/instagram/callback/route.ts` reads and writes `/{app-id}/subscriptions` with `object=instagram`, while Meta docs say Instagram webhooks are not supported there.
- Why it matters: this behavior is undocumented, fragile, and should not remain hidden inside the normal connect flow.
- Affected files: Instagram callback route and operator docs.

### 3. Long webhook route methods

- Risk: medium.
- Smell: long method and mixed responsibilities.
- Evidence: `web/src/app/api/webhooks/instagram/route.ts` and `web/src/app/api/webhooks/facebook/route.ts` each combine verification, validation, parsing, restaurant lookup, contact persistence, idempotency, conversation creation, and backend forwarding.
- Why it matters: safe changes stay expensive and channel-specific behavior is hard to isolate.
- Affected files: both webhook routes and the `_shared` helpers.

### 4. Duplicated backend ingress-to-worker plumbing

- Risk: medium.
- Smell: duplication and unclear boundaries.
- Evidence: `src/routes/facebook.js`, `src/routes/instagram.js`, and `src/lib/webhook-handlers.js` repeat authenticated enqueue and channel-specific load and handoff patterns.
- Why it matters: retry semantics and worker contracts are harder to preserve consistently.
- Affected files: backend routes, queue handlers, and the admin replay surface.

### 5. Duplicated Meta token and channel selection

- Risk: medium-high.
- Smell: duplication and risky coupling.
- Evidence: `src/services/state-machine/channel-send.js`, `src/services/customer-messaging.js`, `src/services/feedback.js`, and `src/services/campaign-service.js` each decide which Meta token or channel path to use.
- Why it matters: fallback order can drift between call sites.
- Affected files: those services plus `src/services/state-machine/channel-context.js`.

### 6. Heuristic-heavy Instagram restaurant resolution

- Risk: high.
- Smell: unclear boundary and implicit side effects.
- Evidence: `web/src/app/api/webhooks/instagram/route.ts` mixes direct lookup, sender-history inference, Page-based recovery, token probing, and database repair writes.
- Why it matters: this is operationally important and difficult to verify without targeted characterization tests.
- Affected files: the Instagram webhook route and shared forwarding or conversation helpers.

### 7. Legacy or stale Meta surfaces

- Risk: low after characterization.
- Smell: dead code and stale terminology.
- Evidence: `src/services/messaging.js` appears unused by runtime, `instagram_webhook_verify_token` remains only in migration history, and `docs/setup/FACEBOOK_MESSENGER_SETUP.md` still describes global token usage that does not match current per-restaurant storage.
- Why it matters: stale surfaces mislead future refactors and operators.
- Affected files: legacy service, docs, env examples, and schema comments.

### 8. Publishing adapters use inconsistent host and token conventions

- Risk: medium.
- Smell: leaky abstraction.
- Evidence: `src/services/social-publishers/instagram-publisher.js` switches behavior based on token prefix and host, while `src/services/social-publishers/facebook-publisher.js` follows a different publish contract.
- Why it matters: publish behavior is correctable via boundary cleanup without changing the public API.
- Affected files: both publisher modules and studio publish gating.

## Recommended Refactoring Sequence

### 1. Baseline characterization

- Objective: freeze current externally observable behavior before structural changes.
- Scope: all Meta-related tests plus new characterization tests around Instagram callback ID mapping, Instagram webhook restaurant-resolution order, outbound Instagram token fallback, and current app-subscription repair behavior.
- Technique: characterization tests and snapshot-style payload fixtures only. No production-code edits beyond test seams when implementation begins.
- Dependencies: none.
- Risk: low.
- Validation: rerun the targeted Meta suite already used, then `npm run test:unit`, `npm test`, `npm --prefix web run build`, and `npm --prefix web run lint`.
- Rollback: delete newly added characterization tests only if they prove invalid assumptions. Do not change runtime behavior in this phase.

### 2. Extract Meta config and credential primitives

- Objective: isolate env parsing, app credential fallback, verify-token lookup, and shared endpoint constants.
- Scope: `web/src/lib/meta-app-config.ts`, webhook shared helpers, connect routes, and publisher helpers where constants are duplicated.
- Technique: Extract Function and Introduce Parameter Object.
- Dependencies: phase 1 tests.
- Risk: low.
- Validation: connect-route tests, webhook-route tests, build, and lint.
- Rollback: revert to inline config reads if any env-resolution mismatch appears.

### 3. Introduce explicit Meta identity vocabulary

- Objective: make app-scoped Instagram user ID, Instagram professional account ID, Instagram sender IGSID, Facebook Page ID, and Facebook sender PSID explicit in code without changing storage yet.
- Scope: Instagram callback route, Instagram webhook route, state-machine channel context, studio connection checks, and relevant shared helpers.
- Technique: Introduce Value Object and adapter-based renaming while keeping existing DB columns and external payloads untouched.
- Dependencies: phases 1 and 2.
- Risk: medium.
- Validation: add tests proving current stored columns still round-trip exactly, then rerun Instagram callback, webhook, and publish tests.
- Rollback: keep new aliases internal and fall back to old names if any call site becomes ambiguous.

### 4. Isolate Instagram account-resolution heuristics

- Objective: move all Instagram restaurant-resolution and repair logic into a dedicated resolver module with explicit ordered strategies.
- Scope: `web/src/app/api/webhooks/instagram/route.ts` plus new helpers under `web/src/app/api/webhooks/_shared/`.
- Technique: Extract Method, Replace Comment with Method, and Separate Query from Modifier while preserving current heuristic order and side effects.
- Dependencies: phases 1 through 3.
- Risk: high.
- Validation: characterization tests for each current resolution path plus integration tests for unknown-account forwarding and idempotency.
- Rollback: preserve the current resolver order behind one orchestration function so the extraction can be reverted as a unit.

### 5. Normalize webhook ingress contracts

- Objective: make Facebook and Instagram webhook routes share one ingress skeleton while keeping channel-specific parsing separate.
- Scope: both Next.js webhook routes plus `web/src/app/api/webhooks/_shared/signature.ts`, `web/src/app/api/webhooks/_shared/conversation.ts`, and `web/src/app/api/webhooks/_shared/forwarding.ts`.
- Technique: Template Method style extraction with channel-specific adapters for verification, payload flattening, and restaurant resolution.
- Dependencies: phases 1 through 4.
- Risk: medium.
- Validation: Facebook and Instagram webhook test suites, admin replay compatibility checks, build, and lint.
- Rollback: preserve public route handlers and split adapters so route-specific behavior can be restored quickly.

### 6. Deduplicate backend enqueue and worker handoff

- Objective: reduce duplication between the Express processing routes and queue workers without changing endpoints or job payload shapes.
- Scope: `src/routes/facebook.js`, `src/routes/instagram.js`, `src/lib/webhook-handlers.js`, and `src/lib/webhook-queue.js`.
- Technique: Extract shared route wrapper and worker loader while keeping queue names, retry policy, and dead-letter behavior unchanged.
- Dependencies: phases 1 through 5.
- Risk: medium.
- Validation: webhook-processing tests, queue retry tests if present, `npm run test:unit`, and `npm test`.
- Rollback: retain existing route paths and queue payload contracts so the worker wrapper can be reverted independently.

### 7. Centralize Meta outbound credential resolution

- Objective: make one authoritative resolver for which token and transport to use for Facebook versus Instagram sends.
- Scope: `src/services/state-machine/channel-send.js`, `src/services/state-machine/channel-context.js`, `src/services/customer-messaging.js`, `src/services/feedback.js`, and `src/services/campaign-service.js`.
- Technique: Extract `MetaCredentialResolver` and `MetaDeliveryStrategy`, preserving the current fallback order exactly.
- Dependencies: phases 1 through 6.
- Risk: medium-high.
- Validation: Facebook messenger tests, Instagram DM tests, any campaign, feedback, or customer-messaging tests, plus a new matrix test for token availability and auth-failure fallback.
- Rollback: keep old send wrappers intact until the resolver is fully characterization-covered.

### 8. Refactor state-machine social handlers for symmetry

- Objective: remove duplicated inbound social handling while keeping channel-specific behavior explicit.
- Scope: `src/services/state-machine.js` and state-machine social helper modules.
- Technique: extract a shared social inbound pipeline, then keep Facebook and Instagram policy hooks for channel-specific reply rules.
- Dependencies: phases 1 through 7.
- Risk: medium-high.
- Validation: end-to-end social inbound tests, regression tests around help, closure, and reply behavior, plus the backend unit suite.
- Rollback: preserve channel-specific entry points and delegate to the shared pipeline so either branch can be restored quickly.

### 9. Quarantine unsupported behavior and remove stale surfaces

- Objective: make unsupported or stale Meta behavior explicit and safely removable.
- Scope: the Instagram app-subscription repair path, legacy `src/services/messaging.js`, stale docs and env examples, and terminology mismatches in comments and readbacks.
- Technique: deprecate behind explicit boundary names first, then remove only after no tests or runtime paths depend on them.
- Dependencies: phases 1 through 8.
- Risk: low to medium.
- Validation: full Meta suite, build, lint, and doc or readback verification.
- Rollback: leave deprecated wrappers in place for one release cycle if production behavior depends on them.

### 10. Clean publish-layer boundaries

- Objective: align publisher abstractions around documented Meta publish contracts without changing the public publish API.
- Scope: `src/services/social-publishers/instagram-publisher.js`, `src/services/social-publishers/facebook-publisher.js`, `src/services/social-publishers/index.js`, and studio publish gating.
- Technique: extract shared Meta publish error parsing and transport selection while keeping `publishInstagramReel` and `publishFacebookReel` stable.
- Dependencies: phases 1 through 3 and phase 7.
- Risk: medium.
- Validation: `tests/unit/studio-social-publishers.test.js`, frontend build, and backend unit coverage.
- Rollback: keep per-platform publishers intact and only share helpers rather than full implementation bodies.

## Test and Validation Plan

### Baseline already verified

- The targeted Meta suite passed for Facebook webhooks, Instagram webhooks, Facebook connection routes, Facebook messenger, Instagram DM, Instagram callback flows, connect scopes, studio publishers, and Meta data deletion.

### Required characterization tests before risky refactors

- Instagram callback should assert the current handling of `/me.id` versus `/me.user_id`.
- Instagram webhook should assert each current restaurant-resolution fallback path and the exact winner order.
- Outbound send tests should assert the current Instagram native-token-first path and the Page-token fallback on auth or permission failure.
- Instagram connect tests should assert current `subscribed_apps` calls and current app-subscription repair behavior as-is.
- Signature tests should add payloads with escaped Unicode and mixed line endings before touching `web/src/app/api/webhooks/_shared/signature.ts`.

### Required commands for implementation phases

- `npm run test:unit`
- `npm test`
- `npm --prefix web run build`
- `npm --prefix web run lint`

### Targeted reruns by subsystem

- Webhooks: `node --test tests/unit/facebook-webhook.test.js tests/unit/instagram-webhook.test.js`
- Facebook connect: `node --test tests/unit/facebook-connection.test.js tests/unit/facebook-social-routes.test.js`
- Instagram connect: `node --test tests/unit/instagram-callback-token-payload.test.js tests/unit/instagram-callback-long-lived-token.test.js tests/unit/instagram-callback-business-account-id.test.js tests/unit/instagram-connect-scopes.test.js`
- Messaging and publish: `node --test tests/unit/facebook-messenger.test.js tests/unit/instagram-dm.test.js tests/unit/studio-social-publishers.test.js`
- Data deletion: `node --test tests/unit/meta-data-deletion-callback.test.js tests/unit/meta-data-deletion-worker.test.js`

### Acceptance bar for each phase

- No route path changes.
- No env var contract changes.
- No DB column rename or semantic flip without an adapter phase first.
- No Meta API endpoint or host change unless required by verified docs and covered by tests.
- No removal of heuristics or unsupported flows until their current behavior is captured and replacement behavior is validated.

## Open Questions and Assumptions

- Open question: should `instagram_account_id` remain the stored compatibility field for the current app-scoped value or be redefined later as the professional account ID? This plan assumes adapter-first and no schema semantic flip during early refactors.
- Open question: does production currently depend on the undocumented `/{app-id}/subscriptions` Instagram repair path? This plan assumes the behavior must stay preserved until production evidence proves it is unnecessary.
- Inferred assumption: the current dual-token Instagram send strategy exists to support both native Instagram Login and older Page-linked fallback behavior. The plan preserves that behavior until product intent says otherwise.
- Open risk: signature verification for non-ASCII payloads may be under-tested relative to Meta payload-validation guidance.
- Open risk: `debug_token.profile_id` should remain heuristic-only and should not be elevated into a canonical identity source.

## Explicitly Out of Scope

- No product-policy changes to Meta scopes, permissions, retry policy, conversation behavior, or publish behavior unless a step explicitly addresses a confirmed bug or unsafe implementation.
- No rewrite of the Meta integration into a new platform layer in one pass.
- No database schema rewrite, column deletion, or semantic migration before adapter-based refactors and characterization coverage exist.
- No removal of legacy or undocumented paths in early phases.
- No expansion into new Meta capabilities beyond those already implemented in this codebase.

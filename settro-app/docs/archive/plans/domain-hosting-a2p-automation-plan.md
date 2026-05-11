# Overarching Plan: End-to-end Settro Domain + Hosting + A2P Automation (Vercel Registrar + `@settro/agency`)

## Summary

Build a new domain automation layer inside `@settro/agency` that runs in the same lifecycle as Twilio provisioning and A2P submission.  
For each eligible Growth/Scale restaurant, the system will generate and evaluate `.com/.net` domain candidates, select the best cheapest candidate under `$12`, optionally auto-purchase it via Vercel Registrar, deploy the generated A2P-compliant site to Vercel, attach/verify the domain, and feed the final website URL into A2P automation.

The plan is explicitly controlled by two flags:
1. `AUTO_PURCHASE_DOMAIN`: controls whether registrar purchase is executed.
2. `AGENCY_AUTO_SUBMIT_ENABLED`: controls whether Twilio A2P live submission is executed.

## Locked product decisions (decision-complete)

1. Registrar/hosting provider is Vercel.
2. Supported TLDs are only `.com` and `.net`.
3. Max purchase cap is `$12` for a one-year term.
4. Candidate generation is deterministic; AI only ranks/optimizes, never bypasses deterministic validation.
5. Vercel project topology is one project per restaurant.
6. If `AUTO_PURCHASE_DOMAIN=false`, purchase is skipped but proposal is still generated and propagated into downstream sandbox/previews.
7. Live A2P submit requires a purchased + verified owned domain; proposed-only domains are sandbox/previews only.

## Current integration points to preserve

1. Trigger path remains `restaurant.agency.setup.requested` via outbox.
2. Website content storage remains existing restaurant columns:
`website_slug`, `generated_website_html`, `generated_privacy_policy`, `generated_terms`, `generated_about`, `generated_contact`, `generated_menu`, `website_generated_at`.
3. A2P canonical fields remain:
`twilio_brand_sid`, `twilio_campaign_sid`, `twilio_messaging_service_sid`, `a2p_status`, `a2p_submission_payload`.
4. Existing Twilio number gating remains:
`twilio_number_status='active'` required for outbound SMS.
5. Existing admin A2P/monitor surfaces remain and are extended, not replaced.

## Public API / interface / schema changes

## 1) New restaurant columns (Supabase migration)

Add:
1. `proposed_domain` `text`.
2. `proposed_domain_tld` `text`.
3. `proposed_domain_price_usd` `numeric(8,2)`.
4. `domain_purchase_status` `text` with check constraint:
`not_started|proposed|purchase_pending|purchase_disabled|purchased|order_failed|project_ready|deployed|domain_attached|domain_verified|ready_for_a2p|action_required`.
5. `domain_order_id` `text`.
6. `domain_order_status` `text`.
7. `domain_selected_at` `timestamptz`.
8. `domain_purchased_at` `timestamptz`.
9. `vercel_project_id` `text`.
10. `vercel_project_name` `text`.
11. `vercel_deployment_id` `text`.
12. `vercel_deployment_url` `text`.
13. `vercel_domain_verified` `boolean` default `false`.
14. `domain_last_error` `text`.
15. `domain_last_error_at` `timestamptz`.

Indexes:
1. `idx_restaurants_domain_purchase_status`.
2. `idx_restaurants_proposed_domain`.
3. `idx_restaurants_domain_order_id`.

## 2) New service env vars (`/agency`)

1. `AUTO_PURCHASE_DOMAIN` required; `true|false`.
2. `VERCEL_API_TOKEN` required.
3. `VERCEL_TEAM_ID` required.
4. `AGENCY_DOMAIN_MAX_PRICE_USD` default `12`.
5. `AGENCY_DOMAIN_SUPPORTED_TLDS` default `com,net`.
6. `AGENCY_DOMAIN_YEARS` default `1`.
7. `AGENCY_DOMAIN_AI_RANK_ENABLED` default `true`.
8. `AGENCY_DOMAIN_ORDER_POLL_INTERVAL_MS` default `300000`.
9. `AGENCY_VERCEL_PROJECT_PREFIX` default `settro-a2p`.
10. `AGENCY_VERCEL_DEPLOY_TARGET` default `production`.

## 3) New/extended internal agency endpoints

1. `GET /internal/domain/:restaurantId` returns domain proposal/purchase/deploy/verify state.
2. `POST /internal/domain/:restaurantId/recheck` forces immediate order/domain verification and workflow resume.
3. Extend existing monitor payload endpoint to include domain fields and domain event stream.

## 4) Admin UI changes

1. Add a “Domain Automation” panel on `/admin/restaurants/[id]/a2p`.
2. Display:
`AUTO_PURCHASE_DOMAIN`, proposal, price, cap check, order state, project/deploy state, domain verification, and effective A2P website URL.
3. Add a `Recheck Domain Status` action.
4. Add clear labels:
`Proposed (not purchased)` and `Owned/Purchased`.

## 5) New agency modules

1. `agency/src/vercel-client.js` for registrar/projects/deployments/domain APIs.
2. `agency/src/domain-selector.js` for deterministic candidate generation + AI ranking.
3. `agency/src/vercel-deployer.js` for file upload + deployment creation.
4. `agency/src/domain-workflow.js` or integrated workflow functions in `agency/src/workflow.js`.

## End-to-end workflow specification

## A) Eligibility and workflow entry

1. Reuse existing outbox event `restaurant.agency.setup.requested`.
2. Domain stage runs for restaurants with onboarding complete and plan in `growth|scale`.
3. If restaurant has existing valid external `custom_domain`, mark `domain_purchase_status='ready_for_a2p'` and skip purchase path.

## B) Candidate generation and selection

1. Normalize base name from `dba_name`, else `legal_business_name`, else `name`.
2. Generate deterministic candidate stems:
`base`, `base-city`, `base-state`, `basecity`, `basestate`, `short-base`.
3. Expand stems to `.com` and `.net`; dedupe and validate syntax.
4. Check availability in bulk via Vercel bulk availability endpoint.
5. Fetch live domain purchase price for available candidates via per-domain price endpoint.
6. Filter to candidates with `purchasePrice <= 12`.
7. Rank by:
lowest price first, AI rank score second, deterministic lexical tie-break third.
8. Persist selected proposal:
`proposed_domain`, `proposed_domain_tld`, `proposed_domain_price_usd`, `domain_purchase_status='proposed'`.

## C) Purchase branch (`AUTO_PURCHASE_DOMAIN` split)

1. If `AUTO_PURCHASE_DOMAIN=true`, continue to real purchase.
2. If `AUTO_PURCHASE_DOMAIN=false`, set `domain_purchase_status='purchase_disabled'`, skip registrar purchase call, continue non-purchase downstream steps with proposal propagated.

## D) Real purchase flow (`AUTO_PURCHASE_DOMAIN=true`)

1. Call Vercel contact-info schema endpoint for selected domain.
2. Build contact payload from restaurant fields:
`rep_*`, business/address fields, fallback validations.
3. Call Vercel buy endpoint with:
`autoRenew=true`, `years=1`, `expectedPrice=selected_price`, `contactInformation=validated_payload`.
4. Persist `domain_order_id`, set `domain_purchase_status='purchase_pending'`.
5. Poll order endpoint until terminal state.
6. On completed:
set `domain_purchase_status='purchased'`, set `domain_purchased_at`, set `custom_domain='https://{domain}'`.
7. On failed:
set `domain_purchase_status='order_failed'`, record `domain_last_error`.

## E) Vercel hosting deployment stage

1. Create or get per-restaurant project:
`{AGENCY_VERCEL_PROJECT_PREFIX}-{restaurant_id_short}`.
2. Build deployable static file set from existing generated fields.
3. Upload files with Vercel `/v2/files`.
4. Create deployment with `/v13/deployments` for the project.
5. Persist `vercel_project_id`, `vercel_project_name`, `vercel_deployment_id`, `vercel_deployment_url`.
6. Set `domain_purchase_status='deployed'`.

## F) Domain attach and verification stage

1. If purchased domain exists:
add domain to project via `POST /v10/projects/{idOrName}/domains`.
2. If returned as unverified:
run verify endpoint and/or poll until verified.
3. Persist `vercel_domain_verified=true` when verified.
4. Set `domain_purchase_status='domain_verified'` then `ready_for_a2p`.
5. If attach/verify fails:
set `domain_purchase_status='action_required'` and persist exact error.

6. If `AUTO_PURCHASE_DOMAIN=false`:
do not attempt real attach/verify of unowned proposed domain.
record simulated attach status in monitor payload and events.

## G) Website URL resolution for A2P payload

1. Live submission URL source:
`custom_domain` only when purchased+verified, else no live submit.
2. Sandbox URL source:
if purchase disabled, use `proposed_domain` in preview payload field.
3. Existing fallback `/r/{slug}` remains only for non-live/sandbox display and internal preview, not for live A2P submit target in this feature path.

## H) A2P submission safety gate

1. Keep current gate:
`AGENCY_AUTO_SUBMIT_ENABLED=false` means sandbox-only submit behavior.
2. Add new gate:
if `AGENCY_AUTO_SUBMIT_ENABLED=true` but no owned+verified domain, block live submit and set `agency_setup_status='action_required'` with explicit reason.
3. Result:
no accidental live Twilio A2P submission using unowned proposed domains.

## I) Status and observability model

1. Emit domain-specific workflow events:
`domain_candidates_generated`, `domain_candidate_selected`, `domain_purchase_disabled`, `domain_purchase_started`, `domain_order_completed`, `domain_order_failed`, `vercel_project_ready`, `vercel_deployment_ready`, `domain_attached`, `domain_verified`.
2. Store compact error payloads in:
`domain_last_error`, `agency_last_error`.
3. Add monitor summary cards:
proposal, order status, deploy status, verification status, final A2P website URL.
4. Keep PII-safe logging:
never log full contact payload or API tokens.

## J) Idempotency and retry policy

1. Candidate selection deterministic per restaurant state snapshot.
2. Purchase call protected by:
`domain_purchase_status` guard + existing workflow lock.
3. Project creation is get-or-create by deterministic project name.
4. Deployment can be recreated safely; latest deployment id overwrites.
5. Retries:
network/429/5xx exponential backoff with jitter; terminal validation errors stop and mark action_required.

## Implementation plan by repo area

1. `agency/src/workflow.js`:
insert domain stage between website generation and A2P submission; add new status transitions and safety gates.
2. `agency/src/index.js`:
add `/internal/domain/:restaurantId` and `/internal/domain/:restaurantId/recheck`.
3. New files:
`agency/src/vercel-client.js`, `agency/src/domain-selector.js`, `agency/src/vercel-deployer.js`.
4. `agency/src/website-generator.js`:
ensure output paths and static artifacts are deploy-ready for Vercel deployment payload.
5. `web/src/app/api/admin/restaurants/[id]/agency/route.ts`:
include domain fields in monitor response.
6. `web/src/components/admin/AgencyWorkflowMonitor.tsx`:
render domain stage graph nodes and live events.
7. `web/src/components/admin/A2PSandboxPanel.tsx`:
include proposed-domain and final URL fields in sandbox payload visualization.
8. `web/src/app/admin/restaurants/[id]/a2p/page.tsx`:
add Domain Automation panel and recheck action.
9. New migration:
`supabase/migrations/<timestamp>_add_vercel_domain_automation_fields.sql`.

## Rollout plan

1. Phase 0:
ship migration + code paths with `AUTO_PURCHASE_DOMAIN=false`, `AGENCY_AUTO_SUBMIT_ENABLED=false`.
2. Phase 1:
enable proposal + pricing + monitor visibility only.
3. Phase 2:
enable deployment automation while purchase still disabled.
4. Phase 3:
enable `AUTO_PURCHASE_DOMAIN=true` for internal test cohort.
5. Phase 4:
enable `AUTO_PURCHASE_DOMAIN=true` for all new Growth/Scale.
6. Phase 5:
backfill existing eligible restaurants with empty `custom_domain`.
7. Phase 6:
turn on live A2P submit only after domain verified SLO stability.

## Test cases and scenarios

1. Candidate generation yields deterministic `.com/.net` list from restaurant name.
2. Availability + pricing filters correctly and enforces `$12` cap.
3. No candidates under cap sets `action_required` with clear reason.
4. `AUTO_PURCHASE_DOMAIN=false` does not call buy API and sets `purchase_disabled`.
5. `AUTO_PURCHASE_DOMAIN=false` still passes `proposed_domain` into sandbox A2P payload preview.
6. `AUTO_PURCHASE_DOMAIN=true` creates order and stores `domain_order_id`.
7. Order polling transitions `purchase_pending -> purchased` on completion.
8. Failed order transitions to `order_failed` with reason captured.
9. Project create/get is idempotent.
10. Deployment upload + create returns and stores deployment identifiers.
11. Domain attach + verify succeeds for purchased domain.
12. Live submit blocked when no owned+verified domain even if auto-submit is on.
13. Live submit path uses `custom_domain` URL in final Twilio payload snapshot.
14. Existing restaurant with manual `custom_domain` is detected and skipped safely.
15. Duplicate outbox events do not duplicate orders or projects.

## Verification command plan

1. `npm run test:unit`
2. `node --test tests/unit/agency/*.test.js`
3. `node --test tests/unit/domain-selector.test.js`
4. `node --test tests/unit/vercel-client.test.js`
5. `node --test tests/unit/vercel-deployer.test.js`
6. `node --test tests/unit/a2p-domain-gating.test.js`
7. `cd web && npm run lint`
8. `cd web && npm run build`

## Assumptions and defaults

1. Vercel billing/payment is configured for the team tied to `VERCEL_TEAM_ID`.
2. Vercel token has required scopes for domains registrar, projects, and deployments.
3. One-year purchase term is used for all domains.
4. Contact schema-driven purchase payload is required per selected TLD.
5. Domain ownership for this flow is restaurant-aligned using restaurant representative/business contact fields.
6. `AGENCY_AUTO_SUBMIT_ENABLED` remains the existing master switch for live A2P submission; this plan adds domain-ownership gating to that existing behavior.

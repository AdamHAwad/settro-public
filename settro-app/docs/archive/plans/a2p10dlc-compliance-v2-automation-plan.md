# A2P10DLC Compliance V2 End-to-End Automation Plan

## Summary
Implement a compliance-hardening upgrade across the full automated A2P lifecycle: website/legal generation, consent capture evidence, Trust Hub + brand + campaign submission, rejection remediation, and post-approval drift controls.  
Use your selected strategy: split campaigns by intent.  
Keep live-submit control on the existing `AGENCY_AUTO_SUBMIT_ENABLED` gate.  
Do not run additional mandatory source-refresh during this planning step; treat refresh as a pre-execution gate.

## Implementation Plan

1. Create compliance data model v2 (no behavior change yet).
Files: `<legacy-workspace>/supabase/migrations/<new_timestamp>_a2p_compliance_v2.sql`.
Changes:
- Add table `restaurant_a2p_campaigns` with deterministic one-row-per-intent records: `intent` (`transactional` or `marketing`), Twilio IDs/status, payload snapshot, last error, timestamps.
- Add columns to `restaurants`: `a2p_marketing_enabled BOOLEAN NOT NULL DEFAULT FALSE`, `a2p_brand_type VARCHAR(32)`, `a2p_compliance_snapshot JSONB`, `a2p_compliance_version VARCHAR(16) NOT NULL DEFAULT 'v2'`.
- Add columns to `contact_submissions`: `consent_version`, `consent_source`, `sms_consent_text`, `marketing_consent_text`, `privacy_policy_url`, `terms_url`, `consent_captured_at TIMESTAMPTZ DEFAULT NOW()`.
- Backfill transactional campaign rows from legacy `restaurants.twilio_campaign_sid`/`restaurants.twilio_usa2p_sid`.
- Backfill `a2p_marketing_enabled=true` only when `restaurants.subscription_plan='scale'` and at least one row exists in `sms_campaigns` for that restaurant; otherwise `false`.
Done when:
- Migration runs idempotently.
- Legacy reads still work without code changes.

2. Introduce a dedicated compliance builder module and replace hardcoded MIXED payload logic.
Files: `<legacy-workspace>/agency/src/a2p-compliance.js` (new), `<legacy-workspace>/agency/src/workflow.js`.
Changes:
- Move A2P payload construction to `buildCampaignProfiles(restaurant, snapshot)` returning deterministic profiles.
- Enforce intent split:
1. `transactional`: usecase `CUSTOMER_CARE`, order/service-only description and samples.
2. `marketing`: usecase `MARKETING`, promo-only description and samples, only included when `a2p_marketing_enabled=true`.
- Standardize keyword sets for all profiles:
1. `opt_out_keywords=['STOP','UNSUBSCRIBE','CANCEL','END','QUIT','REVOKE','OPTOUT']`
2. `help_keywords=['HELP']`
3. `opt_in_keywords=['START','YES']`
- Add `deriveBrandType`: `SOLE_PROPRIETOR` when `business_type='sole_proprietorship'`, else `STANDARD`.
- Replace `missingA2PFields` with conditional required fields:
1. EIN required for `STANDARD`, optional for `SOLE_PROPRIETOR`.
2. Privacy URL, terms URL, and consent snapshot presence required before submit.
Done when:
- No remaining hardcoded `us_app_to_person_usecase: 'MIXED'` in live submit path.
- Sandbox preview and live submit both use the same builder functions.

3. Extend Twilio client interfaces for brand type + profile-based campaign submit.
Files: `<legacy-workspace>/agency/src/twilio-client.js`, `<legacy-workspace>/agency/src/workflow.js`.
Changes:
- Update `createBrandRegistration` signature to accept `brandType` and pass `BrandType` dynamically.
- Submit campaigns by iterating `restaurant_a2p_campaigns` intent records instead of single payload.
- Persist per-intent Twilio status/errors into `restaurant_a2p_campaigns`.
- Keep legacy compatibility: mirror transactional campaign IDs back to `restaurants.twilio_campaign_sid` and `restaurants.twilio_usa2p_sid`.
Done when:
- One restaurant can hold 1-2 active campaign records.
- Legacy paths still see transactional SIDs in restaurant columns.

4. Generate canonical compliance snapshot during website generation and use it everywhere.
Files: `<legacy-workspace>/agency/src/website-generator.js`, `<legacy-workspace>/agency/src/workflow.js`.
Changes:
- Build and persist `restaurants.a2p_compliance_snapshot` containing:
1. canonical consent copy strings (transactional/marketing),
2. policy URLs,
3. terms URLs,
4. cadence language,
5. keyword set,
6. version/hash.
- Ensure campaign payload builder reads this snapshot, not ad-hoc strings.
Done when:
- Every generated site has a stored snapshot version/hash.
- Campaign payload and website consent copy originate from the same snapshot.

5. Update generated legal/contact templates to remove ambiguity and align with payload fields.
Files:
- `<legacy-workspace>/agency/src/templates/website-v2/contact.html`
- `<legacy-workspace>/agency/src/templates/website-v2/privacy.html`
- `<legacy-workspace>/agency/src/templates/website-v2/terms.html`
- `<legacy-workspace>/src/templates/website-v2/contact.html`
- `<legacy-workspace>/src/templates/website-v2/privacy.html`
- `<legacy-workspace>/src/templates/website-v2/terms.html`
Changes:
- Replace static SMS disclosures with template variables from compliance snapshot.
- Fix malformed language (including `Text HELP to for assistance.`).
- Ensure checkboxes stay unchecked by default.
- Add hidden `consent_version` + `consent_source` inputs.
- Keep both template trees byte-aligned for v2 files.
Done when:
- Terms/privacy/contact language matches the exact submitted campaign fields.
- No generic copy that conflicts with intent-specific campaigns.

6. Capture durable consent evidence server-side.
Files: `<legacy-workspace>/web/src/app/api/contact/route.ts`, `<legacy-workspace>/web/src/app/api/customer/data-export/route.ts`.
Changes:
- On form submit, resolve canonical consent text/version from restaurant snapshot and persist evidence columns in `contact_submissions`.
- Keep existing redirect safety logic unchanged.
- Extend data-export payload with new consent evidence fields.
Done when:
- Contact submissions contain immutable consent proof metadata.
- GDPR export includes the new consent evidence fields.

7. Align runtime opt-out/help behavior with declared compliance behavior.
Files: `<legacy-workspace>/src/services/state-machine.js`, `<legacy-workspace>/src/services/sms.js`.
Changes:
- Expand keyword handling in inbound processing for SMS/Facebook/Instagram to include `REVOKE` and `OPTOUT`.
- Add explicit `HELP` short-circuit response path that does not mutate order state.
- Replace periodic footer text from `Reply BYE to end.` to `Reply STOP to opt out.`.
- Keep `BYE` accepted inbound as backward-compatible alias.
Done when:
- Runtime behavior matches legal copy and campaign payload claims.

8. Upgrade admin surfaces for campaign-intent control and compliance observability.
Files:
- `<legacy-workspace>/web/src/components/admin/A2PEditableForm.tsx`
- `<legacy-workspace>/web/src/components/admin/A2PSandboxPanel.tsx`
- `<legacy-workspace>/web/src/components/admin/AgencyWorkflowMonitor.tsx`
- `<legacy-workspace>/web/src/app/admin/restaurants/[id]/a2p/page.tsx`
- `<legacy-workspace>/web/src/app/api/admin/restaurants/[id]/route.ts`
- `<legacy-workspace>/web/src/app/api/admin/restaurants/[id]/agency/route.ts`
Changes:
- Add intent-level campaign editor/readiness view.
- Expose `a2p_marketing_enabled` toggle and compliance snapshot version/hash.
- Sandbox panel: show per-intent payloads + field-by-field preview + mismatch warnings.
- Workflow monitor: fix displayed step order to actual execution order (`twilio_provisioning` before `website_generation`) and show per-intent campaign status chips.
Done when:
- Admin can inspect and control both intents without editing raw JSON.
- Monitor view matches real workflow sequence.

9. Improve rejection remediation and post-approval drift controls.
Files: `<legacy-workspace>/agency/src/workflow.js`.
Changes:
- Map Twilio rejection patterns to deterministic corrective actions and persist to campaign row + restaurant error summary.
- On website/legal regeneration, recompute compliance snapshot hash; if changed for approved restaurants, enqueue `restaurant.agency.setup.requested` with source `compliance_drift`.
- Keep `reconcilePendingApprovals` but update it to reconcile by campaign-intent rows and then derive restaurant aggregate status.
Done when:
- Rejections produce actionable, field-level remediation output.
- Approved restaurants are auto-flagged when compliance-relevant website copy drifts.

10. Rollout with strict safety gates.
Files: `<legacy-workspace>/agency/src/workflow.js`, `<legacy-workspace>/agency/src/index.js`, `<legacy-workspace>/web/src/app/api/admin/restaurants/[id]/agency/sandbox/route.ts`.
Changes:
- Add `AGENCY_A2P_COMPLIANCE_V2_ENABLED` gate for new builder/model path.
- Keep existing `AGENCY_AUTO_SUBMIT_ENABLED` as the only live-submit gate.
- Rollout sequence:
1. Deploy migration with v2 gate off.
2. Deploy code with v2 gate off.
3. Run backfill.
4. Turn v2 gate on while `AGENCY_AUTO_SUBMIT_ENABLED=false`; validate sandbox previews.
5. Turn `AGENCY_AUTO_SUBMIT_ENABLED=true` for canary restaurants.
6. Expand globally after 0 blocker trend.
Done when:
- No live Twilio side effects occur until explicit gate flip.
- Canary completes with zero unresolved blockers.

## Public APIs, Interfaces, and Types Changes

1. Database interface changes.
- `restaurant_a2p_campaigns` new table.
- `restaurants` new compliance and marketing-control columns.
- `contact_submissions` new consent evidence columns.

2. Admin API contract changes.
- `<legacy-workspace>/web/src/app/api/admin/restaurants/[id]/route.ts` accepts/returns new fields: `a2p_marketing_enabled`, `a2p_brand_type`, `a2p_compliance_snapshot`, `a2p_compliance_version`.
- `<legacy-workspace>/web/src/app/api/admin/restaurants/[id]/agency/route.ts` response includes per-intent campaign rows/statuses.

3. Internal workflow payload changes.
- Sandbox preview in `<legacy-workspace>/agency/src/workflow.js` changes from single `campaign_payload` to per-intent payload collection.
- Event processing in `<legacy-workspace>/agency/src/workflow.js` resolves campaign by intent-row mapping, with legacy fallback.

4. Frontend types.
- Extend `Restaurant` and sandbox response interfaces in:
1. `<legacy-workspace>/web/src/app/admin/restaurants/[id]/a2p/page.tsx`
2. `<legacy-workspace>/web/src/components/admin/A2PEditableForm.tsx`
3. `<legacy-workspace>/web/src/components/admin/A2PSandboxPanel.tsx`
4. `<legacy-workspace>/web/src/components/admin/AgencyWorkflowMonitor.tsx`

## Test Cases and Scenarios

1. Unit tests for compliance builders.
Files:
- `<legacy-workspace>/tests/unit/a2p-payload-validator.test.js`
- `<legacy-workspace>/tests/unit/agency/workflow.test.js`
Scenarios:
- Transactional and marketing profiles are generated deterministically.
- Usecase mapping and keyword sets match defaults.
- Conditional EIN requirement works for brand type.
- Snapshot hash changes when legal/consent text changes.

2. Unit tests for domain/sandbox gating.
Files: `<legacy-workspace>/tests/unit/a2p-domain-gating.test.js`.
Scenarios:
- Live submit still blocked without owned+verified domain.
- Sandbox still works with proposed domain.
- v2 path obeys `AGENCY_A2P_COMPLIANCE_V2_ENABLED` and `AGENCY_AUTO_SUBMIT_ENABLED`.

3. Runtime keyword/behavior regression tests.
Files: new unit tests near `<legacy-workspace>/tests/unit/` for state machine and SMS formatting.
Scenarios:
- `STOP/UNSUBSCRIBE/CANCEL/END/QUIT/REVOKE/OPTOUT` opt out across channels.
- `HELP` response path fires and conversation state is preserved.
- Outbound footer text uses STOP.

4. Contact evidence tests.
Files: tests for `<legacy-workspace>/web/src/app/api/contact/route.ts` and data export route.
Scenarios:
- Form submission persists canonical consent snapshot/version.
- Redirect behavior and host allowlist remain intact.
- Export includes new consent evidence fields.

5. Admin UI integration checks.
Scenarios:
- A2P page shows per-intent readiness.
- Sandbox preview shows both campaign payloads and field maps.
- Workflow monitor step order matches runtime order and shows per-intent statuses.

6. Verification commands (post-implementation).
Commands:
- `npm run test:unit`
- `node --test tests/unit/a2p-payload-validator.test.js`
- `node --test tests/unit/agency/workflow.test.js`
- `node --test tests/unit/a2p-domain-gating.test.js`
- `cd <legacy-workspace>/web && npm run lint`
- `cd <legacy-workspace>/web && npm run build`

## Assumptions and Defaults

1. Source-refresh is intentionally deferred in this planning pass per your instruction; execution will include a final source-date sanity check gate before any live submit enablement.
2. Intent split is fixed as `transactional` + optional `marketing`; transactional is always required, marketing only when `a2p_marketing_enabled=true`.
3. `a2p_marketing_enabled` backfill default is conservative: true only for Scale restaurants; otherwise false.
4. `AGENCY_AUTO_SUBMIT_ENABLED` remains the only live-submit control gate; no replacement gate is introduced.
5. Existing approved restaurants are not force-resubmitted automatically; they are migrated to the new model and only re-queued when compliance drift or rejection criteria are met.
6. Legacy compatibility is required: `restaurants.twilio_campaign_sid` and `restaurants.twilio_usa2p_sid` continue to mirror the transactional campaign.
7. Plan mode non-mutation constraint is in effect for this turn; scratchpad file update is deferred to implementation execution.

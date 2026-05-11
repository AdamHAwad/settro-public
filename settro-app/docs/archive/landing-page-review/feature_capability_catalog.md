# Feature Capability Catalog (Runtime Source of Truth)

Date: 2026-02-26  
Scope: runtime code + migrations + active API routes + entitlement gates + last 40 commits

## Method
- Commit-guided baseline: `git log --oneline -n 40` and touched-file review.
- Exploratory validation: route and service sweeps across `src/`, `web/src/app/api/`, `web/src/lib/`, and `supabase/migrations/`.
- Evidence statuses used downstream: `supported`, `partially_supported`, `not_supported`, `outdated_copy`, `needs_legal_decision`.

## Capability Index

| ID | Capability | Runtime Truth | Evidence | Commit Signal |
|---|---|---|---|---|
| CAP-01 | Customer messaging channels | Active channels are SMS, Facebook Messenger, Instagram DM. | `src/services/messaging.js:17-21`, `src/index.js:93-94`, `web/src/app/api/webhooks/facebook/route.ts:169-223`, `web/src/app/api/webhooks/instagram/route.ts:190-241` | `94ebdef`, `45e07f3`, `99c37f1` |
| CAP-02 | WhatsApp support | No active runtime API/routes found for WhatsApp messaging. | codebase search (no matches in `src/services`, `src/routes`, `web/src/app/api`) | N/A (absence confirmed in exploratory pass) |
| CAP-03 | Missed-call recovery | Missed calls trigger automated text-based ordering prompts with state transitions. | `src/services/state-machine.js:366-439` | historical core flow + current state-machine fixes |
| CAP-04 | Consent/opt-out keyword handling | Opt-out keywords include STOP/UNSUBSCRIBE/CANCEL/QUIT/END/BYE/REVOKE/OPTOUT; HELP short-circuit exists. | `src/services/state-machine.js:35-55`, `src/services/state-machine.js:459-477` | recent compliance hardening reflected in scratchpad + state-machine patches |
| CAP-05 | Outbound SMS footer behavior | Footer is `Reply BYE to cancel.` every 8 outbound SMS. | `src/services/sms.js:39-43`, `src/services/state-machine/channel-send.js:65-93` | compliance copy refinements (multiple recent sessions) |
| CAP-06 | POS providers | Square + Clover are active. Toast is deprecated and migrated to generic fallback. | `src/index.js:85-86`, `supabase/migrations/20260210213218_deprecate_toast_pos.sql:1-49`, `src/routes/square.js:1-17`, `src/routes/clover.js:1-17` | `99c37f1` (redemption hardening), prior POS cleanup migration |
| CAP-07 | Payment processing | Runtime includes Square and Clover payment/order routes and tokenized payment flow handlers. | `src/routes/square.js:6-13`, `src/routes/clover.js:6-13`, `web/src/app/api/pay/[token]/route.ts:130-141` | `99c37f1` and POS/payment reliability commits |
| CAP-08 | Subscription plan prices | Canonical plan defaults are Minimal $29, Growth $59, Scale $89. | `web/src/lib/utils.ts:66-84`, `web/src/lib/stripe.ts:40-84` | pricing model stable; surfaced in landing copy |
| CAP-09 | Phone feature gating | Phone features are Growth/Scale (plus legacy `minimum`). | `web/src/lib/utils.ts:187-189` | stable entitlement behavior |
| CAP-10 | Campaign module entitlement | Campaign module currently defaults to all plans (`allPlansEnabled` default true); channel entitlement still gated. | `web/src/lib/utils.ts:37-43`, `web/src/lib/utils.ts:147-179`, `web/src/lib/plan-gate.ts:71-113` | `99c37f1` |
| CAP-11 | Campaign channel gating | Facebook/Instagram channels available when social flag enabled; SMS can be enforced Scale-only. | `web/src/lib/utils.ts:49-53`, `web/src/lib/utils.ts:161-167`, `src/services/campaign-entitlements.js:32-44` | `99c37f1` |
| CAP-12 | Campaign preflight readiness | Channel-specific preflight blocks dispatch when Twilio/A2P/social prerequisites are missing. | `web/src/lib/campaign-dispatch.ts:42-70`, `web/src/app/api/campaigns/[campaignId]/send/route.ts:136-151` | `99c37f1` |
| CAP-13 | Multichannel campaign data model | Schema now supports channel targets, offers, deliveries, and redemptions for sms/facebook/instagram. | `supabase/migrations/20260226120000_campaigns_multichannel_revamp.sql:5-170`, `:93-150` | `99c37f1` |
| CAP-14 | Redemption runtime hardening | Added redemption timestamps/void semantics and reward-value constraints. | `supabase/migrations/20260226133000_campaigns_redemption_runtime_fields.sql:19-51` | `99c37f1` |
| CAP-15 | Studio social publishing channels | Studio publish supports Instagram + Facebook channels only. | `web/src/app/api/studio/projects/[id]/publish/route.ts:11-25`, `src/services/studio-service.js:39`, `src/services/studio-service.js:1774-1788` | `382b88e` through overlay/publish commits + `99c37f1` linkage |
| CAP-16 | Studio offer/campaign linkage | Studio publications can carry campaign/offer CTA keyword + token metadata. | `supabase/migrations/20260226134000_studio_campaign_publication_metadata.sql:4-16`, `src/services/studio-service.js:1692-1723`, `src/services/studio-service.js:1740-1746` | `99c37f1` |
| CAP-17 | Facebook OAuth isolation | Facebook connect/callback writes Facebook page fields only. | `web/src/app/api/social/facebook/connect/route.ts:17-23`, `web/src/app/api/social/facebook/callback/route.ts:174-179` | `94ebdef` |
| CAP-18 | Instagram OAuth isolation | Instagram connect/callback writes Instagram fields; disconnect clears IG fields only. | `web/src/app/api/social/instagram/connect/route.ts:8-14`, `web/src/app/api/social/instagram/callback/route.ts:140-155`, `web/src/app/api/social/instagram/disconnect/route.ts:32-40` | `94ebdef`, `45e07f3` |
| CAP-19 | Webhook verification/signature controls | FB and IG webhook endpoints include verification flows and signature checks. | `web/src/app/api/webhooks/facebook/route.ts:31-59`, `web/src/app/api/webhooks/facebook/route.ts:180-188`, `web/src/app/api/webhooks/instagram/route.ts:138-166`, `web/src/app/api/webhooks/instagram/route.ts:197-207` | `f8aa2f4`, `94ebdef` |
| CAP-20 | Billing self-service controls | Stripe checkout + billing portal + webhook subscription status lifecycle present. | `web/src/app/api/billing/checkout/route.ts:89-111`, `web/src/app/api/billing/portal/route.ts:50-57`, `web/src/app/api/billing/webhook/route.ts:173-221` | stable billing stack + metrics/billing commits |
| CAP-21 | Customer data export | Authenticated customer export endpoint exists (`/api/customer/data-export`). | `web/src/app/api/customer/data-export/route.ts:94-99`, `:153-229`, `:327-347` | privacy/compliance support features |
| CAP-22 | Meta User Data Deletion callback | No dedicated callback endpoint/contract found (`url` + `confirmation_code`). | exploratory search: no matches for `confirmation_code`, `data deletion callback`, `user data deletion` in runtime API/routes | blocker for Meta submission readiness |

## Notes for Landing + Legal Comparison
- CAP-02, CAP-06, CAP-10, CAP-22 are the highest-leverage mismatch drivers for landing/legal updates.
- CAP-05 creates a legal-copy mismatch risk if policy text claims STOP-only footer behavior while runtime footer is BYE-based.

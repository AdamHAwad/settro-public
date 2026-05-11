# Meta Submission Readiness (Facebook/Instagram)

Assessment date: 2026-02-26  
Status: **NOT READY TO SUBMIT**

## Official Requirement References
- Meta App Basic Settings (Privacy URL, Terms URL, User Data Deletion URL):
  - https://developers.facebook.com/docs/development/create-an-app/app-dashboard/basic-settings
- Meta Data Deletion Callback contract (`url` + `confirmation_code`):
  - https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
- Instagram App Review overview:
  - https://developers.facebook.com/docs/instagram-platform/app-review
- Messenger/Instagram review guidance:
  - https://developers.facebook.com/docs/messenger-platform/instagram/app-review

## Checklist (Pass/Fail)

| Requirement | Status | Evidence | Blocker Level | Remediation |
|---|---|---|---|---|
| Public Privacy Policy URL exists | PASS | `https://settro.net/privacy` live and reachable (Playwright capture) | none | Keep URL stable |
| Public Terms URL exists | PASS | `https://settro.net/terms` live and reachable (Playwright capture) | none | Keep URL stable |
| User Data Deletion URL configured + callback behavior implemented | **FAIL** | No runtime callback endpoint found (`confirmation_code`/deletion callback search in API routes) | **P0** | Implement endpoint and register URL in Meta App Basic Settings |
| FB webhook verification + signature validation | PASS | `web/src/app/api/webhooks/facebook/route.ts:31-59`, `:180-188` | none | Maintain verify token/app secret config |
| IG webhook verification + signature validation | PASS | `web/src/app/api/webhooks/instagram/route.ts:138-166`, `:197-207` | none | Maintain verify token/app secret config |
| OAuth flows for FB + IG are separated and channel-scoped | PASS | `web/src/app/api/social/facebook/*`, `web/src/app/api/social/instagram/*` | none | Keep scopes minimal and aligned with requested permissions |
| Privacy/Terms channel claims match actual implemented channels | **FAIL** | Legal pages mention WhatsApp; runtime supports SMS + FB + IG only | **P0** | Update legal text before submission |
| Processor disclosures match runtime architecture | **FAIL** | Legal names GoHighLevel/Lead Connector; runtime SMS stack is Twilio | P1 | Update processor table to actual vendors |
| Opt-out disclosure text aligned with runtime messaging behavior | **FAIL** | Legal STOP/HELP disclosure conflicts with outbound BYE footer policy | P1 | Harmonize legal wording and runtime footer copy |

## Required Meta Deletion Callback Contract
Meta callback response must include at least:

```json
{
  "url": "https://settro.net/deletion-status/<request-id>",
  "confirmation_code": "<opaque-code>"
}
```

## Submission Blockers (Must Clear)
1. Implement and expose User Data Deletion callback endpoint.
2. Update Privacy and Terms to remove unsupported WhatsApp claims.
3. Align legal processor disclosures with actual runtime providers.

## Recommended Pre-Submission Dry Run
1. Validate callback endpoint with a synthetic Meta-style payload.
2. Confirm endpoint returns required JSON fields and logs audit record.
3. Re-open live `/privacy` and `/terms` with Playwright and verify updated channel + processor language.
4. Screenshot the final pages and attach to internal submission evidence packet.

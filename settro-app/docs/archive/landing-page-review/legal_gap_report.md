# Legal Gap Report (Broad Hardening)

Date: 2026-02-26  
Scope: live `/privacy` and `/terms` versus runtime app-layer truth in this repo  
Important: this is implementation-focused analysis, not legal advice.

## Executive Risk Summary
- **P0 blockers (must fix before Meta submission):** 2
- **P1 material accuracy/legal gaps:** 5
- **P2 cleanup/clarity improvements:** 4

## P0 Gaps

### P0-1: Meta User Data Deletion callback endpoint missing
- Legal/Page context: Meta requires a configured User Data Deletion URL and callback behavior.
- Runtime evidence: no endpoint found for Meta deletion callback contract (`confirmation_code`/`url`) in app routes.
- Risk: app-review rejection/block for Facebook/Instagram app permissions.
- Required remediation:
  - Implement callback endpoint and document URL in Privacy Policy and Meta App Basic Settings.
  - Return required JSON fields (`url`, `confirmation_code`) per Meta contract.

### P0-2: Channel scope mismatch (legal says WhatsApp; runtime does not)
- Legal/page evidence:
  - Privacy and Terms repeatedly state WhatsApp support (`/privacy`, `/terms`).
- Runtime evidence:
  - Active channels are SMS + Facebook Messenger + Instagram only (`src/services/messaging.js:17-21`; webhook routes).
  - No WhatsApp runtime path in active app-layer routes/services.
- Risk: materially inaccurate platform representation in legal terms and privacy disclosures.
- Required remediation:
  - Remove WhatsApp claims immediately unless implementation is shipped and review-approved.

## P1 Gaps

### P1-1: Processor disclosure mismatch (GoHighLevel/Lead Connector vs Twilio runtime)
- Legal/page evidence: Privacy subprocessor table names GoHighLevel/Lead Connector for SMS.
- Runtime evidence: SMS stack is Twilio (`src/services/sms.js:7-25`, `src/services/messaging.js:8,35-45`).
- Risk: inaccurate processor disclosure and data-flow representation.
- Required remediation: update processor table to actual processors used in production.

### P1-2: STOP/HELP footer commitments misaligned with runtime outbound footer
- Legal/page evidence: policy footer text repeatedly says `Reply STOP to opt out, HELP for help`.
- Runtime evidence:
  - Outbound SMS footer: `Reply BYE to cancel.` (`src/services/sms.js:39-43`).
  - State machine still honors STOP and related keywords (`src/services/state-machine.js:35,49-51`).
- Risk: policy/runtime inconsistency can create consent-disclosure confusion.
- Required remediation: align legal copy with actual outbound language while preserving accepted keywords.

### P1-3: Terms pricing model conflicts with product pricing model
- Legal/page evidence: Terms says contact us for custom quote, includes discount schedule.
- Runtime evidence: fixed 3-tier pricing (`$29/$59/$89`) in app pricing config.
- Risk: legal/commercial inconsistency and potential sales dispute risk.
- Required remediation: unify terms with live pricing model or clearly explain enterprise exceptions.

### P1-4: Refund and guarantee language not backed by explicit billing logic
- Legal/page evidence: Terms includes detailed refund conditions; landing adds "month two free" guarantee.
- Runtime evidence: Stripe billing portal/checkout exists; no explicit month-two-free automation found.
- Risk: unenforceable promise risk.
- Required remediation: either operationalize guarantees in billing workflow or narrow wording to policy intent.

### P1-5: Over-specific consent statement ("explicit YES before SMS ordering")
- Legal/page evidence: Privacy requires explicit "YES" reply.
- Runtime evidence: flows can start via contextual prompts (`pickup/delivery`, reorder, etc.), not always strict YES literal.
- Risk: legal text can become false for valid alternate flows.
- Required remediation: revise to behavior-based consent language (explicit opt-in/affirmative action), not one literal keyword.

## P2 Gaps

### P2-1: SLA/support language is broad and partially non-operationalized
- Terms mentions support channels/hours and no SLA (generally fine), but some operational assertions (e.g., retries/alerts) are not directly guaranteed in policy-linked runbooks.
- Recommendation: move operational specifics to support docs; keep Terms principle-based.

### P2-2: Minor copy quality issue in privacy A2P paragraph
- Duplicative phrase: "...details to ensure successful registration. to complete carrier filings." appears malformed.
- Recommendation: clean drafting for legal clarity.

### P2-3: International compliance sections may exceed current operational scope
- GDPR/CPRA statements are broad; ensure internal process SLAs/documented workflow can satisfy stated timelines.

### P2-4: Legal pages mention broad platform behavior not surfaced with implementation caveats
- Add explicit "feature availability may depend on platform approvals and account setup" language.

## Hardening Checklist (Actionable)

1. Implement Meta deletion callback endpoint + success confirmation workflow.
2. Update Privacy and Terms channel scope to SMS/Facebook/Instagram only (until WhatsApp is real).
3. Replace processor list with actual production subprocessors.
4. Align opt-out disclosure text with runtime footer behavior and accepted keywords.
5. Align Terms pricing/refunds with live billing model and documented support process.
6. Add revision note and date stamp after legal updates.

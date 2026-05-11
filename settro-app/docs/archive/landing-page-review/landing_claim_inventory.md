# Landing Claim Inventory (`https://settro.net/`)

Capture date: 2026-02-26  
Capture method (required): Playwright CLI Skill workflow (`npx playwright-cli ...`)  
Primary artifacts:
- `.playwright-cli/page-2026-02-26T09-13-32-749Z.yml`
- `.playwright-cli/page-2026-02-26T09-13-33-680Z.png`

## Atomic Claims

| Claim ID | Category | Landing Claim (Atomic) | Snapshot Evidence |
|---|---|---|---|
| L-001 | Positioning | Settro is "AI Ordering for Restaurants." | `...09-13-32-749Z.yml:28` |
| L-002 | POS support | Works with Square + Clover. | `...09-13-32-749Z.yml:30-33` |
| L-003 | Core value | "Turn every missed call into a paid order." | `...09-13-32-749Z.yml:34` |
| L-004 | Product behavior | If calls are missed, AI texts customer in seconds and takes order. | `...09-13-32-749Z.yml:35` |
| L-005 | Channel support | Orders can come via Instagram DM, Facebook Messenger, or text. | `...09-13-32-749Z.yml:98`, `:168` |
| L-006 | Guarantee | "If month one doesn't pay for itself, month two is free." | `...09-13-32-749Z.yml:49`, `:300` |
| L-007 | Pricing anchor | Starting price is $29. | `...09-13-32-749Z.yml:60-61` |
| L-008 | Fees claim | "0% Commission, Ever." | `...09-13-32-749Z.yml:63-64` |
| L-009 | Ops claim | "No extra hires. No extra hardware." | `...09-13-32-749Z.yml:87` |
| L-010 | Feature card | Recover every missed call via instant auto-text. | `...09-13-32-749Z.yml:92-93` |
| L-011 | Feature card | AI handles items, modifiers, special requests from live menu. | `...09-13-32-749Z.yml:97-98` |
| L-012 | Feature card | Order goes straight to POS; customer pays; ticket prints. | `...09-13-32-749Z.yml:102-103` |
| L-013 | POS matrix | Square marked Live. | `...09-13-32-749Z.yml:109-112` |
| L-014 | POS matrix | Clover marked Live. | `...09-13-32-749Z.yml:113-116` |
| L-015 | POS roadmap | ToastTab marked Coming Soon. | `...09-13-32-749Z.yml:117-120` |
| L-016 | POS roadmap | TouchBistro marked Coming Soon. | `...09-13-32-749Z.yml:121-124` |
| L-017 | Performance | "<1 min Response Time." | `...09-13-32-749Z.yml:158-160` |
| L-018 | Capacity | "100+ Order Capacity." | `...09-13-32-749Z.yml:162-164` |
| L-019 | Plan: Minimal | Minimal is $29/mo and includes Instagram + Facebook ordering. | `...09-13-32-749Z.yml:177-199` |
| L-020 | Plan: Growth | Growth is $59/mo with dedicated phone and missed-call->SMS ordering. | `...09-13-32-749Z.yml:195-208` |
| L-021 | Plan: Scale | Scale is $89/mo with win-back campaigns and tracking. | `...09-13-32-749Z.yml:212-227` |
| L-022 | Billing | "Secure payment powered by Stripe. Cancel anytime. No contracts." | `...09-13-32-749Z.yml:229` |
| L-023 | Timeline | "From missed call to paid order in under 5 minutes." | `...09-13-32-749Z.yml:234` |
| L-024 | Flow copy | Step 1 prompt says "Reply YES to order by text." | `...09-13-32-749Z.yml:240` |
| L-025 | FAQ POS | "Square and Clover are live today, and Toast is coming soon." | `...09-13-32-749Z.yml:270` |
| L-026 | FAQ contracts | Month-to-month, no contract, month-two-free guarantee. | `...09-13-32-749Z.yml:278` |
| L-027 | Setup claim | IG/FB ordering goes live instantly after connect; SMS ordering takes 3-5 days. | `...09-13-32-749Z.yml:282` |
| L-028 | Error handling | Customer confirms summary before pay; can correct in chat. | `...09-13-32-749Z.yml:286` |
| L-029 | ROI claim | "Join restaurants already recovering $1,000+/month." | `...09-13-32-749Z.yml:290` |
| L-030 | Footer positioning | Product recovers missed calls and takes orders via text and DMs. | `...09-13-32-749Z.yml:308` |

## Inventory Notes
- These claims were later normalized into the disparity matrix with statuses: `supported`, `partially_supported`, `not_supported`, `outdated_copy`, `needs_legal_decision`.
- `L-015`, `L-016`, `L-024`, `L-026`, and `L-027` are high-priority candidates for copy amendment.

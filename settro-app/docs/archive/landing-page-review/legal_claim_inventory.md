# Legal Claim Inventory (`/privacy` + `/terms`)

Capture date: 2026-02-26  
Capture method (required): Playwright CLI Skill workflow  
Primary artifacts:
- `.playwright-cli/page-2026-02-26T09-13-34-939Z.yml` (Privacy)
- `.playwright-cli/page-2026-02-26T09-13-35-520Z.png` (Privacy screenshot)
- `.playwright-cli/page-2026-02-26T09-13-36-967Z.yml` (Terms)
- `.playwright-cli/page-2026-02-26T09-13-37-630Z.png` (Terms screenshot)

## Privacy Claims

| Claim ID | Claim | Evidence |
|---|---|---|
| P-001 | Privacy last updated Feb 18, 2026. | `...09-13-34-939Z.yml:8` |
| P-002 | Service channels are SMS, Instagram DM, and WhatsApp. | `...09-13-34-939Z.yml:12`, `:51` |
| P-003 | Customers can opt out by replying STOP; explicit YES required before SMS ordering. | `...09-13-34-939Z.yml:14`, `:125` |
| P-004 | OAuth tokens include Instagram/WhatsApp. | `...09-13-34-939Z.yml:62` |
| P-005 | End-customer identity includes WhatsApp ID. | `...09-13-34-939Z.yml:74` |
| P-006 | STOP/HELP commands are the primary SMS disclosure line. | `...09-13-34-939Z.yml:149`, `:291` |
| P-007 | Subprocessors include Meta (Instagram/WhatsApp) and GoHighLevel/Lead Connector for SMS routing. | `...09-13-34-939Z.yml:166-171` |
| P-008 | Data deletion requests handled via privacy@settro.net within ~30 days unless legally required to retain. | `...09-13-34-939Z.yml:157-158` |
| P-009 | CPRA/GDPR rights statements are included. | `...09-13-34-939Z.yml:186-202` |
| P-010 | Footer compliance line uses STOP/HELP language. | `...09-13-34-939Z.yml:240-241` |

## Terms Claims

| Claim ID | Claim | Evidence |
|---|---|---|
| T-001 | Terms last updated Feb 18, 2026. | `...09-13-36-967Z.yml:8` |
| T-002 | Service via SMS, Instagram DM, and WhatsApp (soon). | `...09-13-36-967Z.yml:15`, `:104`, `:115` |
| T-003 | Price is contact-based custom quote. | `...09-13-36-967Z.yml:19`, `:192` |
| T-004 | Refund policy includes first-14-days service-delivery condition. | `...09-13-36-967Z.yml:19`, `:223-234` |
| T-005 | No uptime SLA guarantee. | `...09-13-36-967Z.yml:35`, `:327-333` |
| T-006 | SMS channel stack states GoHighLevel-based SMS + A2P registration. | `...09-13-36-967Z.yml:133-134` |
| T-007 | Meta section is framed as Instagram + WhatsApp policy scope. | `...09-13-36-967Z.yml:247-249` |
| T-008 | Included plan value says unlimited SMS + Instagram DM + WhatsApp. | `...09-13-36-967Z.yml:196` |
| T-009 | 30-day notice on price changes and terms changes. | `...09-13-36-967Z.yml:297-303`, `:457-460` |
| T-010 | Support channels include email, live chat, and help.settro.net knowledge base. | `...09-13-36-967Z.yml:336-344` |
| T-011 | Third-party outages list includes SMS carriers + Meta APIs. | `...09-13-36-967Z.yml:332` |
| T-012 | Governing law and venue are New York. | `...09-13-36-967Z.yml:430-437` |

## Inventory Notes
- Highest-risk legal mismatch candidates are channels (`WhatsApp`) and processor disclosures (`GoHighLevel/Lead Connector`) versus runtime implementation.
- Meta submission blockers are tracked in `meta_submission_readiness.md` and linked to these legal claims.

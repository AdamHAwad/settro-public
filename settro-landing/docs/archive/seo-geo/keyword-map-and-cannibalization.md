# Settro Route Keyword Map + Cannibalization Guardrails

Date: 2026-02-17  
Source of truth: `<repo>/frontend/src/seo/seoManifest.json`

## Route Mapping

| Route | Primary Keyword | Secondary Keywords | Intent | Target Snippet Pattern |
|---|---|---|---|---|
| `/` | `restaurant ai ordering` | `missed call text back restaurant`, `sms ordering for restaurants`, `restaurant phone order automation`, `instagram dm ordering` | Commercial investigation | One-sentence answer-first value prop + 2-3 proof bullets + source links |
| `/calculator` | `restaurant missed call revenue loss calculator` | `missed call revenue calculator restaurant`, `phone order loss calculator`, `restaurant conversion loss from missed calls` | Problem aware / calculator intent | Formula-first summary + assumptions table + source list |
| `/privacy` | `restaurant ai privacy policy` | `restaurant sms compliance tcpa`, `restaurant customer data policy`, `a2p 10dlc privacy policy restaurant` | Informational compliance | Scope statement + rights summary + structured compliance sections |
| `/terms` | `restaurant ai terms of service` | `restaurant sms terms and conditions`, `restaurant automation service terms`, `ai ordering legal terms restaurant` | Informational legal | Agreement summary + sectioned obligations + enforceable legal clauses |

## Cannibalization Rules

1. The homepage owns all "AI ordering + missed call recovery" commercial terms.
2. The calculator page owns all "calculator / revenue loss / missed-call cost" variants.
3. The privacy page owns compliance and data-use intents.
4. The terms page owns contractual/legal intent terms.
5. Do not place calculator-intent keywords in homepage title/H1.
6. Do not place legal-intent keywords in homepage or calculator titles/H1.
7. Keep one primary keyword per route title and one matching H1 only.

## Current Status

- Keyword mapping is finalized and non-overlapping.
- Numeric volume/difficulty values are blocked by DataForSEO API auth (`status_code=40100`).
- Once API auth is fixed, this map remains valid and only numeric columns in CSV files require backfill.

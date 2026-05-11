# GEO Method Traceability (Princeton 9 Methods)

Date: 2026-02-17

## Coverage Matrix

| GEO Method | Implementation Evidence | Status |
|---|---|---|
| Cite sources | Source links in hero + calculator methodology (`frontend/src/components/Hero.tsx`, `frontend/src/pages/Calculator.tsx`) | ✅ |
| Statistics addition | Revenue calculations and quantified benchmarks in calculator + hero stats (`frontend/src/pages/Calculator.tsx`, `frontend/src/components/Hero.tsx`) | ✅ |
| Quotation addition | Expert quote with attribution to National Restaurant Association CEO (`frontend/src/components/Hero.tsx`, `frontend/src/pages/Calculator.tsx`) | ✅ |
| Authoritative tone | Answer-first and operationally specific language in hero/calculator copy | ✅ |
| Easy-to-understand | Short answer-first paragraphs and explicit formulas in calculator | ✅ |
| Technical terms | Use of POS, conversion leakage, A2P/TCPA, AI workflow terminology across routes | ✅ |
| Unique words | Expanded copy and structured phrasing in hero + calculator + legal pages | ✅ |
| Fluency optimization | Tightened sentence structure and extractable blocks in conversion pages | ✅ |
| Avoid keyword stuffing | No repeated keyword stuffing patterns in titles/body copy | ✅ |

## Structured Retrieval Additions

- FAQ schema sourced from canonical FAQ JSON:
  - `frontend/src/content/faqItems.json`
- Home prerender includes FAQPage for crawler-visible extraction:
  - `frontend/scripts/prerender.mjs`
- Comparison table added for machine-parseable contrasts:
  - `frontend/src/pages/Calculator.tsx`
- Public PDF citation asset:
  - `frontend/public/settro-missed-call-recovery-playbook.pdf`

## Notes

- GEO implementation is complete in local code and prerender output.
- Production visibility of the expanded schema/content is pending frontend deployment.

# Owner-Question Wave Completion Report

Status: site-side implementation and live validation are complete. Full 100% tactic closeout is still blocked by one external access requirement: ChatGPT search was not logged in on Brave Person 1, so the 23-prompt ChatGPT citation pass could not be completed.

Final verification timestamp: `2026-04-01T18:35:57Z`

## Completion Summary

- Local proof passed with `npm --prefix <repo>/settro-landing/frontend run build`.
- Live production parity passed for all 36 manifest routes. `live-route-issues.json` is empty.
- The one live site defect found during external validation was fixed and deployed: invalid `speakable.cssSelector` values on non-question pages caused Schema.org validator failures on production.
- Representative external validator checks now pass for all 9 target URLs in both Schema.org Validator and Google Rich Results Test.
- Lighthouse spot checks completed for the 4 required live URLs on mobile and desktop.
- Google AI Overviews, Perplexity, and Bing/Copilot were checked for all 23 owner-question prompts.
- ChatGPT search remains blocked by platform access because Brave Person 1 is not logged in for citation-grade search.

## Production Parity Result

- Routes checked: `36`
- HTTP status failures: `0`
- Canonical mismatches: `0`
- Missing expected JSON-LD types on live HTML: `0`
- Owner-question pages with missing H1, direct answer, visible freshness, author, hub link, or decision/checklist block: `0`
- Cluster-linking pages with missing question-cluster links: `0`
- Proof assets returning non-200: `0`

Evidence:

- [live-route-matrix.csv](<repo>/settro-landing/docs/seo-geo/completion/2026-04-01-owner-question-wave/live-route-matrix.csv)
- [live-route-issues.json](<repo>/settro-landing/docs/seo-geo/raw/owner-question-wave-20260401/live-route-issues.json)

## Validator Result Summary

- Schema.org Validator checks run: `9`
- Google Rich Results Test checks run: `9`
- Blocking validator failures remaining: `0`

Representative outcomes:

- Homepage: Schema.org Validator passed with `WebPage`, `FAQPage`, `SoftwareApplication`, `Organization`, and `WebSite`; Rich Results Test reported `3 valid items`.
- Owner-question pages: Schema.org Validator passed with `WebPage`, `BreadcrumbList`, and `FAQPage`; Rich Results Test reported `Breadcrumbs` and `FAQ`.
- Commercial hubs: Schema.org Validator passed with `WebPage`, `BreadcrumbList`, `FAQPage`, and `SoftwareApplication`; Rich Results Test reported `Breadcrumbs`, `FAQ`, and `Software Apps`.
- Calculator: Rich Results Test exposes `Breadcrumbs` only. This is recorded as a valid result, not a blocker.

Evidence:

- [validators.csv](<repo>/settro-landing/docs/seo-geo/completion/2026-04-01-owner-question-wave/validators.csv)

## Performance Summary

Lighthouse ran against these live URLs on mobile and desktop:

- `/`
- `/calculator`
- `/how-do-i-win-back-inactive-restaurant-customers`
- `/restaurant-re-engagement-campaigns`

Results:

- SEO score: `100` on all 8 runs
- CLS max: `0.000`
- LCP range: `5.65s` to `6.43s`

Assessment:

- No Lighthouse finding showed answer content or schema missing from initial page response.
- The elevated LCP appears site-wide across the checked pages and is consistent with existing JS and third-party tag weight, not a new owner-question-wave regression.
- Under this tactic, this is recorded as a non-blocking performance note rather than a blocker to closeout.

Evidence:

- [performance-matrix.csv](<repo>/settro-landing/docs/seo-geo/completion/2026-04-01-owner-question-wave/performance-matrix.csv)

## AI Citation Summary

Platforms completed:

- Google AI Overviews: `23/23` prompts checked
- Perplexity: `23/23` prompts checked
- Bing/Copilot: `23/23` prompts checked

Current classifications:

- Google: `23/23` `not_cited_but_extractable`
- Perplexity: `23/23` `not_cited_but_extractable`
- Bing/Copilot: `23/23` `not_cited_but_extractable`
- ChatGPT: `23/23` `blocked_by_platform_access`

Important result:

- `wrong_settro_route_cited`: `0`

Interpretation:

- The current issue is not route cannibalization. Across the completed platforms, Settro is not yet being cited for these prompts, but the intended routes are live, structurally extractable, and not being replaced by the wrong Settro page.
- This points to off-site authority and indexing latency, not an on-site answer-ownership defect.

Evidence:

- [ai-citation-matrix.csv](<repo>/settro-landing/docs/seo-geo/completion/2026-04-01-owner-question-wave/ai-citation-matrix.csv)
- [chatgpt-login-required.png](<repo>/settro-landing/docs/seo-geo/raw/owner-question-wave-20260401/aeo/chatgpt-login-required.png)

## Blocking Issues Fixed

- Production schema validation was failing because several non-question pages advertised `speakable.cssSelector` values that do not exist in prerendered live HTML.
- This was fixed in [seoManifest.json](<repo>/settro-landing/frontend/src/seo/seoManifest.json) by reducing those selectors to `["h1"]` on the affected non-question routes.
- The fix was built, pushed, deployed, and verified live before the validator pass was rerun.

## Non-Blocking Notes

- Schema.org Validator briefly rate-limited one request with an unusual-traffic interstitial. The rerun passed and the corrected screenshot and JSON evidence are included.
- Google Rich Results Test for `/calculator` reports only `Breadcrumbs`. That is valid for the current page and does not indicate a schema defect.
- No current Google, Perplexity, or Bing citations were observed for the 23 owner-question prompts. This is recorded as indexing/authority latency, not a site bug.

## Remaining Action Required For 100% Completion

One step remains:

- Log into `chatgpt.com` in Brave Person 1, then rerun the 23-prompt ChatGPT citation pass and update [ai-citation-matrix.csv](<repo>/settro-landing/docs/seo-geo/completion/2026-04-01-owner-question-wave/ai-citation-matrix.csv).

Until that is done, the tactic is not honestly at `100%` completion because `blocked_by_platform_access` rows remain for ChatGPT.

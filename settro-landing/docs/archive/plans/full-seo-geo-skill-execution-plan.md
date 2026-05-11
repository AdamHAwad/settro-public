# Full SEO + GEO Skill Execution Plan for `settro.net` (Complete, Decision-Ready)

## Summary
This plan applies the `$seo-geo` skill end-to-end (all 5 workflow steps + platform-specific optimization + monitoring), using your choices:
- Rendering: **Prerender core routes**
- Bot policy: **Most effective for GEO** (implemented as broad citation/crawl access while keeping model training disallowed by default)
- Tooling: **Full stack** (DataForSEO + ongoing monitoring)

### Current Audit Snapshot (from live checks on February 16–17, 2026)
1. `https://settro.net/robots.txt` returns `200` with `content-type: text/html`, contains Cloudflare-managed bot directives, and currently disallows `GPTBot` and `ClaudeBot`.
2. `https://settro.net/sitemap.xml` returns HTML, not XML sitemap.
3. `/`, `/privacy`, `/terms`, `/calculator` all return the same title/description/OG shell metadata.
4. No route-level canonical tags.
5. No Twitter card tags.
6. JSON-LD exists but only minimal `WebSite` schema.
7. `https://www.settro.net` currently returns `403` (not a canonical 301 to apex).
8. Internal route mismatch exists in `<repo>/frontend/src/pages/TermsOfService.tsx` (`/privacy-policy` link while router uses `/privacy`).

---

## Important Public Interfaces / Types / Artifacts to Add
1. Add route SEO config type in frontend:
   - File: `<repo>/frontend/src/seo/seoTypes.ts`
   - Interface: `RouteSeoConfig` with `title`, `description`, `canonicalUrl`, `ogTitle`, `ogDescription`, `ogImage`, `twitterTitle`, `twitterDescription`, `twitterImage`, `schema`.
2. Add reusable SEO head component:
   - File: `<repo>/frontend/src/seo/SeoHead.tsx`
   - Uses `react-helmet-async`.
3. Add schema builders:
   - File: `<repo>/frontend/src/seo/schemas.ts`
   - Functions for `Organization`, `WebPage`, `FAQPage`, `SoftwareApplication`.
4. Add crawl artifacts:
   - `<repo>/frontend/public/robots.txt`
   - `<repo>/frontend/public/sitemap.xml`
5. Add prerender pipeline:
   - `<repo>/frontend/scripts/prerender.mjs`
   - Pre-render exact routes: `/`, `/privacy`, `/terms`, `/calculator`.
6. Add SEO/GEO reporting outputs:
   - `<repo>/docs/seo-geo/baseline-audit.md`
   - `<repo>/docs/seo-geo/keyword-research.csv`
   - `<repo>/docs/seo-geo/competitor-gap.csv`
   - `<repo>/docs/seo-geo/implementation-report.md`

---

## Implementation Plan (Use Skill in Full)

## Phase 1: Baseline Audit + Data Capture (Skill Step 1 + Step 5 baseline)
1. Run free technical audit:
   - `python3 <repo>/.agents/skills/seo-geo/scripts/seo_audit.py "https://settro.net"`
2. Capture route metadata snapshots:
   - `curl` checks for `/`, `/privacy`, `/terms`, `/calculator`.
3. Capture robots/sitemap/header correctness:
   - `curl -I` and body checks for `/robots.txt`, `/sitemap.xml`, apex and www host behavior.
4. Save findings to `<repo>/docs/seo-geo/baseline-audit.md` with P0/P1/P2 severity mapped to `<repo>/.agents/skills/seo-geo/references/seo-checklist.md`.
5. Run Lighthouse locally (avoid PSI 429 issues) for mobile+desktop on `/` and `/calculator`; record LCP/CLS/TBT baselines.

Exit criteria:
- Baseline report committed with reproducible commands and dated measurements.

---

## Phase 2: Keyword Research + Competitor Intelligence (Skill Step 2, full stack)
1. Export DataForSEO creds:
   - `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`.
2. Define seed cluster (US, en):
   - `restaurant ai ordering`, `missed call text back`, `sms ordering for restaurants`, `restaurant phone order automation`, `instagram dm ordering`.
3. Run skill scripts and store outputs:
   - `keyword_research.py`
   - `related_keywords.py`
   - `autocomplete_ideas.py`
   - `serp_analysis.py`
   - `domain_overview.py` for `settro.net` and 3–5 SERP competitors
   - `competitor_gap.py` for each competitor pair
   - `backlinks.py` for `settro.net` and top competitor
4. Build keyword map file:
   - `/` targets “AI ordering for restaurants” cluster
   - `/calculator` targets “missed call revenue loss calculator restaurant”
   - `/privacy` and `/terms` target compliance-intent queries (secondary)
5. Produce final keyword documents:
   - `<repo>/docs/seo-geo/keyword-research.csv`
   - `<repo>/docs/seo-geo/competitor-gap.csv`

Exit criteria:
- Primary and secondary keywords assigned per route with volume/difficulty and competitor evidence.

---

## Phase 3: Technical SEO Foundation Fixes (Skill Step 4 technical)
1. Add explicit `robots.txt` in `<repo>/frontend/public/robots.txt`:
   - Allow: `Googlebot`, `Bingbot`, `msnbot`, `PerplexityBot`, `ChatGPT-User`, `GPTBot`, `ClaudeBot`, `anthropic-ai`, `Google-Extended`, `Applebot-Extended`.
   - Include `Sitemap: https://settro.net/sitemap.xml`.
   - Keep `ai-train=no` as default policy, set `search=yes,ai-input=yes` where applicable.
2. Add explicit XML sitemap in `<repo>/frontend/public/sitemap.xml`:
   - URLs: `/`, `/privacy`, `/terms`, `/calculator`.
   - Include `lastmod`, `changefreq`, `priority`.
3. Fix canonical host behavior:
   - Cloudflare/Railway DNS + edge rule to 301 `www.settro.net` → `https://settro.net/`.
4. Ensure route link correctness:
   - Fix `/privacy-policy` references in `<repo>/frontend/src/pages/TermsOfService.tsx` to `/privacy`.
5. Add dedicated OG image asset (1200x630) in public assets; replace favicon-based OG image.

Exit criteria:
- `robots.txt` is plain text and bot-allow policy is effective.
- `sitemap.xml` returns valid XML.
- `www` canonical redirect is 301 to apex.

---

## Phase 4: Route-Level Metadata + Prerender (Skill Step 4 on-page + crawlability)
1. Install and wire `react-helmet-async` in `<repo>/frontend/src/main.tsx`.
2. Build `SeoHead` + route config map and apply per route in:
   - `<repo>/frontend/src/App.tsx`
   - `<repo>/frontend/src/pages/Calculator.tsx`
   - `<repo>/frontend/src/pages/PrivacyPolicy.tsx`
   - `<repo>/frontend/src/pages/TermsOfService.tsx`
3. Add tags per route:
   - Unique `<title>` (50–60 chars)
   - Unique `<meta name="description">` (150–160 chars)
   - Canonical
   - Open Graph (`og:title`, `og:description`, `og:url`, `og:image`, `og:type`)
   - Twitter Card (`summary_large_image`, `twitter:title`, `twitter:description`, `twitter:image`)
4. Implement deterministic prerender script (`<repo>/frontend/scripts/prerender.mjs`) to emit static HTML for four routes after Vite build.
5. Ensure deploy uses prerendered files (not single shell only).

Exit criteria:
- `curl` on each route returns unique metadata and route-relevant H1 in HTML before JS execution.

---

## Phase 5: Structured Data Expansion (Skill Step 4 schema + Step 3 GEO)
1. Replace minimal homepage schema with `@graph`:
   - `Organization`
   - `WebSite`
   - `SoftwareApplication` (Settro offering)
   - `WebPage`
2. Add `FAQPage` schema using exact FAQ entries from `<repo>/frontend/src/components/FAQ.tsx`.
3. Add `WebPage` schema on `/privacy`, `/terms`, `/calculator` including:
   - `dateModified`
   - `inLanguage`
   - `publisher`
   - `speakable` selectors where applicable.
4. Validate with:
   - Google Rich Results Test
   - Schema.org Validator
5. Log validation evidence in `<repo>/docs/seo-geo/implementation-report.md`.

Exit criteria:
- Zero blocking schema errors; FAQ rich result eligibility confirmed.

---

## Phase 6: GEO Content Optimization (Skill Step 3, full Princeton methods)
Apply all 9 methods with explicit controls on homepage and calculator page first, then legal pages where useful.

1. Cite Sources:
   - Add 2–3 authoritative citations per major claim section.
2. Statistics Addition:
   - Add source-backed numeric claims in Hero, ProblemStats, FAQ, calculator explanatory copy.
3. Quotation Addition:
   - Add 1–2 attributed expert quotes in relevant sections.
4. Authoritative Tone:
   - Remove weak/hedging phrasing from conversion-critical sections.
5. Easy-to-Understand:
   - Answer-first opening paragraphs and concise explanations.
6. Technical Terms:
   - Include precise restaurant-tech terms naturally (A2P 10DLC, POS, conversion rate, missed-call recovery).
7. Unique Words:
   - Reduce repetitive phrasing in FAQ/hero sections.
8. Fluency Optimization:
   - Tighten paragraph flow and transitions.
9. Prevent Keyword Stuffing:
   - Enforce max density guideline and editorial review.

Content structure requirements:
- Answer-first above fold.
- H1 > H2 > H3 integrity.
- Lists/tables where comparisons exist.
- Short paragraphs (2–3 sentences target).

Exit criteria:
- GEO checklist in `geo-research.md` fully checked for priority pages.

---

## Phase 7: Platform-Specific Optimization (Skill platform section, complete)
1. ChatGPT:
   - Publish/update high-value pages with fresh `dateModified`.
   - Improve domain authority through backlinks and branded citations.
2. Perplexity:
   - Ensure `PerplexityBot` access.
   - FAQ schema fully implemented.
   - Add at least one high-value public PDF resource page for citation opportunities.
3. Google AI Overviews:
   - Expand E-E-A-T signals (author/about/company trust details).
   - Strengthen citation-backed factual claims.
4. Copilot/Bing:
   - Submit sitemap in Bing Webmaster.
   - Set up IndexNow (key file + submit script in deploy).
5. Claude:
   - Ensure Brave discoverability by crawlability and fact-dense content structure.

Exit criteria:
- Each platform checklist from `<repo>/.agents/skills/seo-geo/references/platform-algorithms.md` has explicit pass/fail evidence.

---

## Phase 8: Validation, Submission, Monitoring (Skill Step 5, complete)
1. Validation commands/tests after each deploy:
   - SEO audit script
   - Route-level `curl` metadata checks
   - `robots.txt` and `sitemap.xml` checks
   - Lighthouse (mobile/desktop)
   - Schema validation links.
2. Search engine onboarding:
   - Google Search Console: property verify + sitemap submit.
   - Bing Webmaster: property verify + sitemap submit + IndexNow.
3. Reporting:
   - Create `SEO/GEO Optimization Report` format from skill in `<repo>/docs/seo-geo/implementation-report.md`.
4. Ongoing cadence:
   - Weekly: crawl/index/errors + Core Web Vitals.
   - Monthly: keyword gaps + competitor deltas + GEO citation tracking.
   - Quarterly: full skill rerun.

Exit criteria:
- Monitoring cadence operational with owner + schedule + report template.

---

## Test Cases and Scenarios (Acceptance Suite)
1. `robots.txt` correctness:
   - Scenario: `curl -I https://settro.net/robots.txt`
   - Expect: `200`, `content-type: text/plain`, all required bots present and allowed.
2. `sitemap.xml` correctness:
   - Scenario: `curl https://settro.net/sitemap.xml`
   - Expect: valid XML `<urlset>` with 4 canonical URLs.
3. Route metadata uniqueness:
   - Scenario: `curl` each route and inspect title/description/canonical/OG/Twitter.
   - Expect: route-specific, non-duplicated values.
4. Prerendered semantic content:
   - Scenario: `curl` each route and search for route H1.
   - Expect: H1 present in HTML without JS execution.
5. Schema validity:
   - Scenario: Google Rich Results + Schema.org validation.
   - Expect: no critical errors; FAQ eligible.
6. Canonical host:
   - Scenario: `curl -I https://www.settro.net`
   - Expect: 301 to `https://settro.net/`.
7. Internal link integrity:
   - Scenario: crawl internal links from prerendered pages.
   - Expect: no broken route references (`/privacy-policy` removed).
8. Performance threshold:
   - Scenario: Lighthouse CI mobile + desktop.
   - Expect: LCP <2.5s target, CLS <0.1, no severe regressions.

---

## Assumptions and Defaults
1. Default GEO-max policy chosen: allow citation/retrieval bots broadly; keep AI training disallowed unless you later request otherwise.
2. Prerendering is implemented for exactly `/`, `/privacy`, `/terms`, `/calculator`.
3. Full DataForSEO workflow is authorized and credentials are available.
4. Production DNS/edge rules are manageable (Cloudflare and deploy platform access available).
5. PageSpeed API may rate-limit; Lighthouse CLI is the baseline source of truth when PSI returns 429.
6. Plan Mode prevented direct scratchpad file edits this turn; scratchpad updates are queued for implementation execution.

---

## Scratchpad Update to Apply During Execution
Append a new entry to `<repo>/codex_scratchpad.md` with:
1. Session title: “SEO/GEO full-skill planning for settro.net”
2. What changed: baseline audit findings + decision-locked plan
3. Mistake logged: broad `rg` scan noise; rule: always scope searches to app folders
4. Correction captured: bot policy optimized for GEO effectiveness
5. Next-time rule: confirm crawl artifacts (`robots.txt`, `sitemap.xml`, canonical host) before content tuning

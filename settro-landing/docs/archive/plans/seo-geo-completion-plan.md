## 100% SEO/GEO Completion Plan for `settro.net` (All Skill Steps, Max Effectiveness)

### Summary
Current state is strong but not complete. To reach true 100%, we will close implementation drift, finish blocked keyword research, harden technical SEO/performance, execute external validator/indexing workflows, and add platform-specific authority signals (ChatGPT/Perplexity/Google AIO/Copilot/Claude).  
This plan is decision-complete and executable as written.

### Credentials and Access Needed From You (to unblock execution)
Provide this package first.

| Item | Required | Why | Format |
|---|---|---|---|
| DataForSEO login | Yes | Complete Step 2 keyword/competitor/backlink data | `DATAFORSEO_LOGIN` |
| DataForSEO password | Yes | Complete Step 2 keyword/competitor/backlink data | `DATAFORSEO_PASSWORD` |
| Cloudflare zone access for `settro.net` | Yes | Fix `www` 403 -> 301, verify bot access/rules, caching headers | Account with Zone:DNS+Rules+Cache permissions |
| Google Search Console owner access | Yes | Verify indexing coverage, submit sitemap, check enhancements | Add executor email as Owner |
| Bing Webmaster Tools access | Yes | Bing/Copilot indexing verification + sitemap submission | Add executor email access |
| Railway deploy access (frontend service) | Yes | Publish finalized SEO artifacts and monitoring scripts | Project/service deploy permission |

Optional but recommended for maximum effectiveness:

| Item | Required | Why | Format |
|---|---|---|---|
| Google PageSpeed Insights API key | No | Higher-volume CWV checks in CI monitoring | `PAGESPEED_API_KEY` |
| Ahrefs or Semrush access/API | No | Backlink strategy acceleration and authority tracking | API key or UI seat |
| GA4 property access | No | Tie SEO/GEO changes to conversion impact | Editor access |

### Scope and Success Criteria
1. **Step 1 (Website Audit):** 100% when all P0/P1 checklist items are green on production and re-auditable via scripts.
2. **Step 2 (Keyword Research):** 100% when all target keywords have real difficulty/volume data, competitor gaps quantified, and route-level keyword map finalized.
3. **Step 3 (GEO):** 100% when all priority pages implement 9-method GEO coverage (where applicable) and AI-extractable schema/content is present in prerendered HTML.
4. **Step 4 (Traditional SEO):** 100% when technical/on-page/schema/performance checklist items are met with production proof.
5. **Step 5 (Validate & Monitor):** 100% when validators/indexing checks are executed, documented, and on recurring cadence.

---

## Implementation Plan

### Phase 0: Baseline Lock and Source-of-Truth Consolidation
1. Create a single SEO route manifest as source of truth and remove divergence between runtime head updates and prerender output.
2. Replace duplicate metadata/schema definitions currently split across:
`<repo>/frontend/src/seo/routeSeo.ts` and `<repo>/frontend/scripts/prerender.mjs`.
3. Ensure prerendered home includes all intended schema blocks (currently home prerender emits only 3 blocks, missing WebPage + FAQPage).
4. Update documentation to reflect native `SeoHead` approach (remove stale `react-helmet-async` references in report docs).

**Definition of done:** `frontend/dist/index.html` includes Organization + WebSite + SoftwareApplication + WebPage + FAQPage and matches route manifest.

---

### Phase 1: Step 1 Completion (Website Audit 100%)
1. Re-run and store production audit using:
`python3 <repo>/.agents/skills/seo-geo/scripts/seo_audit.py "https://settro.net"`.
2. Verify and document production headers/content for:
`/`, `/privacy`, `/terms`, `/calculator`, `/robots.txt`, `/sitemap.xml`, `https://www.settro.net`.
3. In Cloudflare, implement canonical host rule:
`https://www.settro.net/*` -> `https://settro.net/$1` (301).
4. Confirm AI bots remain allowed in served `robots.txt` and no Cloudflare rule overrides block GPTBot/Claude/Perplexity/Bing.
5. Update baseline report:
`<repo>/docs/seo-geo/baseline-audit.md` with fresh timestamps and outcomes.

**Definition of done:** all audit commands pass, `www` returns 301, and `robots/sitemap` are served as correct MIME types from production.

---

### Phase 2: Step 2 Completion (Keyword Research 100%)
1. Load `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`.
2. Run full DataForSEO sequence:
- `keyword_research.py`
- `related_keywords.py`
- `autocomplete_ideas.py`
- `serp_analysis.py`
- `domain_overview.py`
- `competitor_gap.py`
- `backlinks.py`
3. Replace `unknown` and `partial` placeholders in:
`<repo>/docs/seo-geo/keyword-research.csv` and `<repo>/docs/seo-geo/competitor-gap.csv`.
4. Produce route-to-keyword mapping with:
- 1 primary + 3-5 secondary keywords per route.
- Intent label and target snippet pattern.
5. Add explicit keyword cannibalization check and resolve overlaps.

**Definition of done:** all target rows have measured volume/difficulty and numeric competitor deltas; keyword map is final and unambiguous.

---

### Phase 3: Step 3 Completion (GEO Optimization 100%)
1. Apply full 9-method GEO pass across priority pages (`/`, `/calculator`, `/privacy`, `/terms`) with method-to-content traceability.
2. Add at least one expert quotation with attribution on commercial pages.
3. Ensure statistics and citations are present in answer-first sections and source links remain valid.
4. Ensure FAQ schema uses canonical FAQ data and is visible in prerendered HTML.
5. Add extractable structured sections for AI retrieval:
- concise answer blocks,
- list-form process breakdowns,
- comparison table where applicable.
6. Publish a public PDF asset for Perplexity/AI citation propensity (for example: implementation brief, benchmark note, or ordering operations guide) under `frontend/public/`.

**Definition of done:** each GEO method has explicit evidence in code/content and homepage prerender output contains crawlable FAQ schema + answer-first summary.

---

### Phase 4: Step 4 Completion (Traditional SEO 100%)
1. Enforce route-level unique title/description/canonical/OG/Twitter on all live routes.
2. Extend schema coverage:
- WebPage with `datePublished` + `dateModified`,
- BreadcrumbList for non-home routes,
- author/publisher completeness where applicable.
3. Validate image accessibility and SEO hygiene:
- all images with descriptive alt text,
- descriptive file names for key share assets,
- external links with `rel="noopener noreferrer"`.
4. Improve Core Web Vitals to targets:
- LCP < 2.5s mobile/desktop on `/` and `/calculator`,
- CLS < 0.1,
- keep JS/CSS payload and render-blocking assets reduced.
5. Keep sitemap freshness and route parity synchronized with actual routes.

**Definition of done:** P0/P1 checklist items are green; CWV targets met on production for priority routes.

---

### Phase 5: Step 5 Completion (Validate and Monitor 100%)
1. Execute Google Rich Results Test and Schema.org Validator for each route and store results.
2. Submit sitemap in Search Console and Bing Webmaster Tools.
3. Execute IndexNow submit script post-deploy:
`npm -C <repo>/frontend run seo:indexnow`.
4. Perform indexing verification checks:
- Google: `site:settro.net`
- Bing: `site:settro.net`
- Brave: `site:settro.net` in Brave Search (for Claude coverage signal).
5. Create recurring monitoring runbook with weekly/monthly/quarterly tasks and thresholds in:
`<repo>/docs/seo-geo/implementation-report.md`.

**Definition of done:** validator outputs are clean, sitemap is accepted in GSC/Bing, IndexNow returns success, and monitoring cadence is operational.

---

### Platform-Specific Maximum-Effectiveness Actions
1. **ChatGPT:** increase branded authority signals and update core commercial copy at least every 30 days.
2. **Perplexity:** maintain FAQ schema, add PDF resources, preserve semantic answer-first structures.
3. **Google AI Overviews:** strengthen E-E-A-T with author credentials, citations, and topical cluster linking.
4. **Copilot/Bing:** keep Bing index health green and IndexNow pipeline active.
5. **Claude:** verify Brave discoverability periodically and maintain high factual density content.

---

## Important Changes/Additions to Public APIs/Interfaces/Types
1. Expand route SEO interface in:
`<repo>/frontend/src/seo/seoTypes.ts`
to include explicit structured-data metadata fields (for example `datePublished`, `dateModified`, breadcrumb config, author metadata).
2. Add new schema builders in:
`<repo>/frontend/src/seo/schemas.ts`
for `BreadcrumbList` and optional `Article` where relevant.
3. Refactor prerender contract in:
`<repo>/frontend/scripts/prerender.mjs`
to consume one canonical manifest and output exact schema parity with runtime head configuration.

---

## Test Cases and Scenarios
1. **Build and prerender parity**
- Command: `npm -C <repo>/frontend run build`
- Assert: each prerendered route has unique title/description/canonical/OG/Twitter + expected JSON-LD blocks.
2. **Robots and sitemap integrity**
- Assert `robots.txt` serves `text/plain`, includes required AI bots, and references sitemap.
- Assert `sitemap.xml` serves `text/xml` with current canonical URLs.
3. **Host canonicalization**
- Assert `https://www.settro.net/...` returns 301 to `https://settro.net/...`.
4. **Schema validity**
- Rich Results Test and Schema.org Validator pass for `/`, `/calculator`, `/privacy`, `/terms`.
5. **Performance thresholds**
- Lighthouse or PSI confirms LCP/CLS targets for `/` and `/calculator`.
6. **Indexing readiness**
- GSC/Bing show sitemap accepted and no blocking crawl errors.
7. **Keyword dataset completeness**
- No `unknown` or `partial` statuses in keyword/competitor outputs.

---

## Assumptions and Defaults Chosen
1. We optimize four current public routes first: `/`, `/calculator`, `/privacy`, `/terms`.
2. DataForSEO is the default keyword intelligence source for Step 2 completion.
3. Search Console and Bing Webmaster are executed with UI access first; API automation is optional acceleration.
4. “100% completion” means all mandatory skill workflow outputs are implemented, validated on production, documented, and monitorable.
5. If third-party paid SEO tools are unavailable, the plan remains fully executable using DataForSEO + Google/Bing/Cloudflare + existing scripts.



----

Credential values were removed during repository cleanup. Load `DATAFORSEO_LOGIN`
and `DATAFORSEO_PASSWORD` from the approved credential manager if this archived
plan ever needs to be replayed.

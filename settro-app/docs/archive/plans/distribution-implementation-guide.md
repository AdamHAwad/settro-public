# Settro Distribution Implementation Guide

This guide turns the seven distribution tactics from the transcript into a concrete plan for the current Settro codebase.

The goal is not to chase every growth channel at once. The goal is to operationalize the channels this product is already structurally capable of supporting.

## Current Position In This Repo

Settro already has more distribution surface area than a typical early-stage product:

- The landing site already has answer-style SEO pages, schema support, a calculator, FAQ content, and a source-mapped playbook.
- The app already has product loops that can become growth loops: `Phone`, `Campaigns`, `Studio`, `Referrals`, `Customers`, and `Customer Feedback`.
- The app also generates public restaurant surfaces such as hosted pages and menu pages, which can support both discovery and proof.

Key code anchors:

- Landing route shell: `settro-landing/frontend/src/App.tsx`
- Landing SEO config: `settro-landing/frontend/src/seo/routeSeo.ts`
- Landing SEO manifest: `settro-landing/frontend/src/seo/seoManifest.json`
- Solution page content system: `settro-landing/frontend/src/content/solutionPages.json`
- Existing free tool: `settro-landing/frontend/src/pages/Calculator.tsx`
- Existing answer-engine-style page: `settro-landing/frontend/src/pages/SocialOrderingPlaybook.tsx`
- Dashboard metrics and charts: `settro-app/web/src/app/(dashboard)/dashboard/DashboardPage.tsx`
- Dashboard stat cards: `settro-app/web/src/app/(dashboard)/dashboard/_components/StatsSection.tsx`
- Dashboard charts and social status: `settro-app/web/src/app/(dashboard)/dashboard/_components/ChartsSection.tsx`
- Campaigns: `settro-app/web/src/app/(dashboard)/campaigns/CampaignsClient.tsx`
- Studio: `settro-app/web/src/app/(dashboard)/studio/StudioClient.tsx`
- Referrals: `settro-app/web/src/app/(dashboard)/referrals/page.tsx`
- Feedback and review flow: `settro-app/web/src/app/feedback/[orderId]/page.tsx`
- Hosted restaurant site: `settro-app/web/src/app/r/[slug]/page.tsx`
- Hosted menu page: `settro-app/web/src/app/m/[slug]/page.tsx`

## Two Prerequisites Before Scaling Traffic

### 1. Make lead capture and attribution canonical

Right now there are two different contact handlers in the repo:

- `settro-landing/src/routes/api.ts` expects `name`, `email`, `phone`, `restaurantName`, `message`
- `settro-app/web/src/app/api/contact/route.ts` expects slug-based contact data with consent metadata

That is not fatal, but it is ambiguous. Before paying for attention, Settro needs one canonical acquisition path with:

- one lead ingestion endpoint
- one source taxonomy
- one place where UTM, partner, referral, and page-origin metadata are stored
- one follow-up path after form submission or signup

If this is not fixed first, the rest of the guide will create traffic that cannot be attributed cleanly.

### 2. Move SEO/AEO content onto crawl-friendly rendering

The current landing implementation is a Vite SPA using `BrowserRouter`. That is fine for product marketing pages at small scale, but it is a weak base for serious programmatic SEO and answer-engine optimization.

Before scaling content aggressively, move SEO routes to a stack that produces stable HTML per route:

- Next.js App Router with static generation
- Astro
- another static rendering pipeline with deterministic route output

Do not try to scale to hundreds of pages on a pure client-routed architecture and expect reliable indexing or LLM citation behavior.

### Skill Invocation Policy

Use skills as quality gates, not as excuses to automate slop.

- Prefer existing local skills and installed skills that audited as `Safe` with `0 alerts` and `Low Risk`.
- Skills that audited as `Med Risk` can still be useful, but only as conditional research or review aids with human approval before anything ships.
- Do not default to marketplace skills that audited as `Critical Risk`, especially for content generation or research automation.
- For every tactic below, invoke the listed skills deliberately and in sequence. Do not let any one skill own the whole workflow end to end.

## Recommended Order Of Operations

### Phase 1: Fix the funnel and publish high-intent answer pages

1. Canonicalize contact capture and attribution.
2. Publish 10 to 20 factual answer pages around high-intent restaurant questions.

### Phase 2: Build the search engine

1. Migrate landing content to static or server-rendered routes.
2. Expand the existing solution-page system into a repeatable content model.
3. Ship the first programmatic cluster at 50 to 100 pages, not 10,000.

### Phase 3: Turn product outputs into distribution

1. Add shareable dashboard/report artifacts.
2. Use Studio output in campaigns and outbound content.
3. Build a weekly repurposing pipeline.

### Phase 4: Layer in scalable acquisition bets

1. Test one niche newsletter buy or sponsorship.
2. Ship a narrow public MCP server as an experiment.

## 1. MCP Server As Sales Team

### Fit For Settro

Moderate. This is worth testing, but it is not the first distribution lever to push for this product.

Settro is strongest when the question is operational and specific:

- "How much revenue is my restaurant losing from missed calls?"
- "How do I recover phone orders without adding another tablet?"
- "Can Square or Clover support direct-order recovery from SMS or DMs?"
- "What should I measure if I want to move orders from phone and Instagram into one workflow?"

Those are good MCP-style questions.

### What Already Exists

- Missed-call loss framing in `settro-landing/frontend/src/pages/Calculator.tsx`
- Structured workflow and source-backed content in `settro-landing/frontend/src/pages/SocialOrderingPlaybook.tsx`
- Operational metrics in the dashboard query layer and stats components

### High-Level Implementation

1. Create a public, read-only MCP server for prospect questions, not customer data.
2. Expose a small tool set:
   - `estimate_missed_call_loss`
   - `compare_direct_order_recovery_options`
   - `assess_social_ordering_readiness`
   - `generate_settro_fit_summary`
3. Back the responses with the calculator model, current public claims, and explicit caveats.
4. Return concise answers plus a CTA to the calculator, relevant solution page, or demo request.
5. Publish to major MCP registries and monitor which prompts lead to real traffic.

### Settro Plan

1. Use the existing calculator logic and public workflow pages as the first knowledge base, not private restaurant records.
2. Ship a narrow first tool set around Settro's strongest discovery questions:
   - missed-call revenue estimate
   - Square vs. Clover workflow fit
   - social ordering readiness
   - "is Settro a fit for my restaurant?" assessment
3. Host the MCP server separately from the product app so it stays public, lightweight, and easy to iterate.
4. Route every tool response to one of three destinations:
   - calculator for self-serve demand capture
   - solution page for education
   - demo request for high-intent buyers
5. Treat this as an experiment after attribution is fixed, not the primary acquisition engine for the next 90 days.

### Skills To Invoke

1. Invoke existing `technical-writing` when defining the MCP surface, tool descriptions, and prospect-facing answer boundaries.
2. Invoke `documentation-writer` for final MCP documentation, registry-facing README material, and tool reference polish. Install if missing with `npx skills add github/awesome-copilot@documentation-writer -g -y`.
3. Invoke `analytics-tracking` before launch so every MCP click-through and handoff is attributable. Install if missing with `npx skills add coreyhaines31/marketingskills@analytics-tracking -g -y`.
4. Invoke existing `context7-cli` when validating MCP SDK usage and current package conventions.
5. Invoke existing `safe-refactoring` if MCP logic is embedded into product code rather than hosted as a separate public service.

### Tools Involved

- TypeScript MCP SDK
- Railway or another lightweight Node host
- telemetry for invocation volume and lead handoff
- public content and pricing data already in the repo

### KPI

- MCP installs
- tool invocations
- click-throughs to calculator and signup
- sales-qualified conversations sourced from MCP

### Important Constraint

Do not connect this first version to private restaurant data. Keep it public and deterministic.

## 2. Programmatic SEO

### Fit For Settro

Very high. This is one of the best fits in the transcript for the current product.

Settro already has the beginnings of a content system:

- keyword-specific solution pages
- a calculator
- FAQ content
- structured schema
- source-labeled educational content

### What Already Exists

- Route-level SEO config in `settro-landing/frontend/src/seo/routeSeo.ts`
- SEO manifest in `settro-landing/frontend/src/seo/seoManifest.json`
- reusable content model in `settro-landing/frontend/src/content/solutionPages.json`
- keyword-targeted routes in `settro-landing/frontend/src/App.tsx`

### Best Initial Clusters

Start with combinations where Settro has real product truth today:

- POS x workflow
  - Square missed-call recovery
  - Clover missed-call recovery
  - Square SMS ordering
  - Clover Instagram ordering
- channel x intent
  - restaurant Instagram DM ordering
  - restaurant Facebook Messenger ordering
  - restaurant missed-call text back
- restaurant type x workflow
  - pizza shop missed-call recovery
  - quick-service phone ordering automation
  - takeout-heavy restaurant SMS ordering

Do not start with city pages unless there is actual local proof, local examples, or operator-specific local context. Otherwise those pages will be thin.

### High-Level Implementation

1. Move SEO routes to static or server-rendered output.
2. Promote `solutionPages.json` into a first-class content source for page generation.
3. Build a dataset for each cluster:
   - keyword pattern
   - user intent
   - proof points
   - supported channels
   - supported POS integrations
   - relevant sources
4. Create one reusable template with:
   - direct answer
   - workflow explanation
   - comparison table
   - checklist
   - FAQ
   - source block
   - CTA
5. Publish 50 to 100 pages first.
6. Check indexation, query impressions, and signups before scaling.

### Settro Plan

1. Start with three Settro-native clusters:
   - missed-call recovery
   - Square and Clover direct-order workflows
   - social ordering for restaurants
2. Convert the current `solutionPages.json` model into a generator that can produce more route variants without changing the component structure.
3. Build the first batch around combinations Settro can defend today:
   - `square` x `missed calls`
   - `clover` x `missed calls`
   - `instagram` x `ordering`
   - `facebook messenger` x `ordering`
   - restaurant-type modifiers such as pizza, takeout, and quick-service
4. Keep every page tied to an actual workflow, actual integration, or actual metric already visible in the product.
5. Stop after the first 50 to 100 pages and measure indexation, impressions, and lead rate before expanding further.

### Skills To Invoke

1. Invoke `programmatic-seo` first for page-pattern selection, thin-content risk review, template strategy, and crawl architecture. Install if missing with `npx skills add coreyhaines31/marketingskills@programmatic-seo -g -y`.
2. Invoke `seo` for technical SEO, canonicalization, robots, sitemap, and structured data checks. Install if missing with `npx skills add addyosmani/web-quality-skills@seo -g -y`.
3. Invoke `page-cro` before publishing any page template so the pages are not only indexable but also conversion-oriented. Install if missing with `npx skills add coreyhaines31/marketingskills@page-cro -g -y`.
4. Invoke existing `technical-writing` to keep each page factual, scoped, and useful rather than verbose.
5. Invoke `copy-editing`, existing `humanizer`, and existing `de-ai-ify` as the editorial cleanup stack before any pSEO batch goes live. Install `copy-editing` if missing with `npx skills add coreyhaines31/marketingskills@copy-editing -g -y`.
6. Invoke `seo-content-brief` only as a conditional briefing assistant for keyword intent, outline, and competitor-gap review. Install if missing with `npx skills add inferen-sh/skills@seo-content-brief -g -y`. Its audit was `Safe / 1 alert / Med Risk`, so use it for briefs only, not raw page generation.
7. Invoke `seo-geo` only as a conditional audit and schema-research layer for GEO-specific checks, references, and keyword tooling. Install if missing with `npx skills add resciencelab/opc-skills@seo-geo -g -y`. Its audit was `Safe / 0 alerts / Med Risk`, so keep a human reviewer in the loop.

### Tools Involved

- Firecrawl or manual scraping for structured research
- Search Console
- Ahrefs/Semrush for keyword expansion
- JSON or MDX content pipeline
- static route generation in Next.js or Astro

### KPI

- indexed pages
- impressions and clicks by cluster
- pages generating demo requests
- pages cited by LLMs or linked externally

### Important Constraint

Quality has to be structural, not cosmetic. Do not do variable-swapped location pages. Keep each cluster tied to a real workflow and a real claim Settro can defend.

## 4. Answer Engine Optimization

### Fit For Settro

Very high. The repo already contains the right content patterns.

The social ordering playbook is close to the right template for AEO because it is factual, source-labeled, and answer-oriented.

### What Already Exists

- FAQ content in `settro-landing/frontend/src/components/FAQ.tsx`
- route schema generation in `settro-landing/frontend/src/seo/routeSeo.ts`
- source-mapped playbook content in `settro-landing/frontend/src/pages/SocialOrderingPlaybook.tsx`
- comparison-heavy solution pages in `settro-landing/frontend/src/pages/SolutionPage.tsx`

### Best AEO Page Types

- direct question pages
  - "Can restaurants take orders from Instagram DMs?"
  - "How do missed-call text backs work for restaurants?"
  - "Does Square support direct-order recovery by text?"
- factual comparison pages
  - "phone ordering system vs. missed-call text back"
  - "SMS ordering vs. marketplace ordering"
- glossary and framework pages
  - "restaurant direct-order recovery"
  - "restaurant social ordering"
  - "restaurant response rate"

### High-Level Implementation

1. Build an answer library with one page per high-intent buyer question.
2. Keep each page short, direct, and source-backed.
3. Use explicit headings, bullet answers, tables, and FAQ blocks.
4. Add first-party evidence where possible:
   - anonymized aggregate dashboard metrics
   - operational definitions
   - workflow diagrams
5. Monitor whether ChatGPT and Perplexity cite the pages.

### Settro Plan

1. Use the current playbook style as the model for all answer pages: factual, direct, source-labeled, and tied to an operator workflow.
2. Publish the first wave around questions buyers actually ask before demos:
   - how missed-call text back works
   - whether restaurants can take orders from Instagram DMs
   - how Square or Clover fits direct-order recovery
   - what metrics matter for phone and DM ordering
3. Reuse real product language from the dashboard and workflow pages so the answers stay consistent with the product.
4. Add first-party evidence using aggregate dashboard concepts already visible in the product, such as missed calls, order sources, response rate, and 5-star review generation.
5. Review those pages manually in ChatGPT and Perplexity each week until Settro sees citation traction.

### Skills To Invoke

1. Invoke `seo` for technical page hygiene and schema validation. Install if missing with `npx skills add addyosmani/web-quality-skills@seo -g -y`.
2. Invoke `seo-aeo-audit` as a conditional audit layer focused on AI-citation visibility, answer structure, and AEO review. Install if missing with `npx skills add warpdotdev/oz-skills@seo-aeo-audit -g -y`. Its audit was `Safe / 0 alerts / Med Risk`, so use it for review, not for autonomous publishing.
3. Invoke `seo-geo` as a conditional GEO research and schema helper when working on citation-oriented pages. Install if missing with `npx skills add resciencelab/opc-skills@seo-geo -g -y`. Keep manual review in place because its audit was `Med Risk`.
4. Invoke existing `technical-writing` so answer pages stay concise, factual, and source-aware.
5. Invoke `copy-editing`, existing `humanizer`, and existing `de-ai-ify` before publishing answer pages to remove AI tone and preserve citation-worthiness.
6. Invoke existing `architecture-diagrams` when a workflow answer would be stronger with a visual system or process diagram.

### Tools Involved

- existing schema utilities
- Search Console
- manual LLM citation testing
- optional citation monitoring tools

### KPI

- LLM citations
- branded search lift
- referral traffic from AI tools
- answer-page to demo conversion

### Important Constraint

Citation-worthy content is not the same as long content. Keep it direct and defensible.

## 5. Make Product Outputs Sharable

### Fit For Settro

High. The app already produces outputs people may want to show internally or publicly.

The strongest candidates are not generic screenshots. They are identity or proof artifacts.

### What Already Exists

- Studio-generated promo reels in `settro-app/web/src/app/(dashboard)/studio/StudioClient.tsx`
- dashboard stat surfaces in `settro-app/web/src/app/(dashboard)/dashboard/_components/StatsSection.tsx`
- reviews and feedback loop in `settro-app/web/src/app/feedback/[orderId]/page.tsx`
- referral sharing flow in `settro-app/web/src/app/(dashboard)/referrals/page.tsx`

### Best Shareable Artifacts

For restaurant operators:

- "Orders recovered this week" card
- "Missed-call recovery revenue" card
- "5-star reviews generated this month" card
- "Fastest-growing menu item" card
- a published Studio reel with subtle Settro branding

For Settro itself:

- calculator result cards
- case-study snapshots
- benchmark visuals from anonymized aggregate data

### High-Level Implementation

1. Pick one proof artifact from the dashboard.
2. Add an "Export image" and "Copy share text" action.
3. Design the artifact so the restaurant looks good and Settro branding stays secondary.
4. Add one Studio-driven share path:
   - publish reel
   - auto-generate post caption
   - optionally attach a direct-order CTA
5. Measure how often exported artifacts lead to referred visits or signups.

### Settro Plan

1. Start with one internal-brag artifact and one public-brag artifact.
2. Internal-brag artifact:
   - weekly recovered orders
   - recovered revenue
   - 5-star reviews generated
   This is for Slack, Teams, owners, and managers.
3. Public-brag artifact:
   - Studio-generated reel or campaign creative with subtle Settro attribution
   This is for social sharing.
4. Add export and share actions to the dashboard first, then extend the same pattern to calculator outputs.
5. Make every shareable asset reinforce the operator's identity, not Settro's branding.

### Skills To Invoke

1. Invoke existing `design-taste-frontend` when designing share cards, exported reports, and brag artifacts so they look like premium product outputs rather than generic screenshots.
2. Invoke `social-content` for caption strategy, channel adaptation, and share framing around exported artifacts. Install if missing with `npx skills add coreyhaines31/marketingskills@social-content -g -y`.
3. Invoke `copy-editing` on share text, captions, and prefilled social copy. Install if missing with `npx skills add coreyhaines31/marketingskills@copy-editing -g -y`.
4. Invoke existing `technical-writing` for internal-share variants that need concise, factual summaries for owners and operators.
5. Invoke existing `playwright` when validating exported assets, share layouts, and any browser-generated imagery or OG flows.
6. Invoke existing `imagegen` only when a polished raster asset is needed and the design cannot be produced cleanly in product UI.

### Tools Involved

- existing dashboard metrics and chart data
- image export tooling such as `html-to-image` or OG-image endpoints
- existing Studio media pipeline
- referral and attribution plumbing

### KPI

- share/export rate per active restaurant
- referred visits from shared artifacts
- partner and customer referrals tied to artifact use

### Important Constraint

Make the user look smart. If the asset feels like an ad for Settro, restaurants will not share it.

## 6. Buy Or Sponsor A Niche Newsletter

### Fit For Settro

Medium to high. This is not a code-first tactic, but it can work well once attribution is fixed.

The audience is narrow and valuable: restaurant operators, multi-location owners, POS-specific communities, and restaurant marketing newsletters.

### What Already Exists

- product-specific landing routes
- referral logic already present in the app
- registration flows that can accept referral state

### What Is Missing

- partner-specific landing pages
- clean UTM and partner attribution end to end
- newsletter-specific offer tracking
- partner reporting

### High-Level Implementation

1. Create partner-specific pages for each newsletter or sponsor placement.
2. Give each placement a unique source code, UTM set, and offer.
3. Store attribution at signup and lead-capture time.
4. Build a simple reporting view:
   - visits
   - leads
   - demos
   - paid conversions
5. Only then test paid placements or acquisitions.

### Settro Plan

1. Do not start with acquisition. Start with sponsorships and direct placements in narrow restaurant and operator newsletters.
2. Target segments where Settro's message is strongest:
   - independent restaurant owners
   - multi-location operators
   - Square-heavy and Clover-heavy restaurant audiences
   - restaurant marketing and off-premise commerce newsletters
3. For each placement, create a dedicated landing page with:
   - a matching headline
   - a specific calculator or demo CTA
   - a unique partner code
4. Feed all of those signups into one attribution layer so Settro can see lead quality by source.
5. Only consider buying a newsletter outright after Settro can prove conversion economics on smaller placements.

### Skills To Invoke

1. Invoke `analytics-tracking` before any sponsorship goes live so partner codes, UTMs, assisted conversions, and revenue attribution are measurable. Install if missing with `npx skills add coreyhaines31/marketingskills@analytics-tracking -g -y`.
2. Invoke `page-cro` for partner landing pages and sponsorship-specific CTA paths. Install if missing with `npx skills add coreyhaines31/marketingskills@page-cro -g -y`.
3. Invoke existing `technical-writing` to keep sponsorship copy grounded, factual, and aligned with the target audience.
4. Invoke `copy-editing`, existing `humanizer`, and existing `de-ai-ify` to remove generic GTM tone from newsletter copy and partner pages.
5. Invoke `persona-researcher` only if Google Workspace is connected and the team wants to organize newsletter targets, notes, and partner research in Docs/Sheets. Install if missing with `npx skills add googleworkspace/cli@persona-researcher -g -y`. This skill depends on Google Workspace utility skills.
6. Invoke `newsletter-curation` only as a conditional helper for editorial structure and issue-format analysis, not as an autonomous sending engine. Install if missing with `npx skills add inferen-sh/skills@newsletter-curation -g -y`. Its audit was `Safe / 1 alert / Med Risk` and it depends on `infsh`, so keep it human-supervised.
7. Invoke existing `agent-browser` or existing `browser-use` when manually auditing newsletter marketplaces, sponsor listings, and public issue archives.

### Tools Involved

- UTM tracking
- CRM or Supabase lead storage
- simple reporting in admin or dashboard
- manual sourcing through marketplaces, Substack, X, and direct outreach

### KPI

- CAC by newsletter
- demo-to-close rate
- payback period
- assisted conversions after follow-up

### Important Constraint

Do not buy a newsletter until you can trace the full path from first click to paid account.

## 7. AI Content Repurposing Engine

### Fit For Settro

High. The product already creates visually useful assets, and the market benefits from repeated education.

Restaurant operators do not need abstract AI commentary. They need repeated, concrete, workflow-led content.

### What Already Exists

- promo reel demo assets on the landing site
- Studio generation and publish flow
- answer pages and playbook pages
- dashboard metrics that can become benchmark content

### Best Content Inputs

- founder voice memos
- teardown videos of missed-call revenue loss
- before/after ordering workflow walkthroughs
- case-study notes from restaurants using Settro
- Studio-generated creative examples

### High-Level Implementation

1. Record one 20 to 30 minute pillar input each week.
2. Transcribe it.
3. Extract the strongest claims, examples, and operator advice.
4. Turn that into:
   - short posts
   - one newsletter
   - one answer page
   - one short-form video or reel
   - one sales asset for outbound or demos
5. Keep a human editor in the loop. Do not publish raw AI output.

### Settro Plan

1. Use a single weekly source input from the founder or team:
   - one teardown
   - one workflow explainer
   - one operator lesson
   - one product demo
2. Turn that input into channel-specific content Settro already has product support for:
   - X and LinkedIn posts about missed-call recovery economics
   - one newsletter
   - one answer page or comparison page
   - one short-form clip or Studio-backed social asset
   - one sales one-pager or demo follow-up asset
3. Keep the editorial lens tight: restaurant operations, direct-order economics, missed calls, DM ordering, reviews, and promo content tied to revenue.
4. Build a small reference library from the best-performing posts and pages so future repurposing gets sharper instead of noisier.
5. Measure consistency first, then performance. The first goal is weekly output without slop.

### Skills To Invoke

1. Invoke `social-content` for platform adaptation, hook design, posting cadence, and social packaging of the weekly pillar input. Install if missing with `npx skills add coreyhaines31/marketingskills@social-content -g -y`.
2. Invoke existing `technical-writing` when turning the pillar input into newsletters, answer pages, or sales follow-up documents.
3. Invoke `copy-editing`, existing `humanizer`, existing `de-ai-ify`, and existing `essay-polish` as the anti-slop editorial stack before anything ships.
4. Invoke existing `playwright` when QA-ing public landing pages or content layouts that will be reused in external channels.
5. Invoke existing `design-taste-frontend` when the repurposed output becomes a designed page, visual asset, or interactive content format.
6. Do not default to the marketplace `content-repurposing` skill for this plan. Its install audit returned `Safe / 1 alert / Critical Risk`, so this guide deliberately prefers the safer stack above.

### Tools Involved

- transcription
- LLM drafting
- content scheduler
- existing Studio media workflow
- internal content calendar

### KPI

- weekly publishing consistency
- qualified inbound leads
- assisted conversions from content touches
- reuse rate of one pillar asset across channels

### Important Constraint

This only works if the content is tied to actual operator pain and actual product capability. Avoid generic "AI for restaurants" content.

## Best Bets For Settro Right Now

If Settro follows the transcript and picks only a few bets first, the best current combination is:

1. free tool
2. AEO
3. programmatic SEO
4. shareable outputs

That order matches the current repo better than starting with MCP or newsletter acquisition.

## Suggested 90-Day Execution Plan

### Weeks 1-2

- Canonicalize contact capture and attribution.
- Add source tracking to every CTA, tool, and signup path.
- Tighten the calculator and turn it into a better lead surface.

### Weeks 3-4

- Move SEO content routes to static or server-rendered pages.
- Publish 10 to 20 answer pages.
- Create one more free tool after the calculator.

### Month 2

- Launch the first programmatic SEO cluster at 50 to 100 pages.
- Ship one shareable dashboard artifact.
- Turn Studio output into a repeatable social publishing workflow.

### Month 3

- Start the weekly content repurposing engine.
- Test one newsletter partnership or sponsorship.
- Launch a narrow public MCP server if earlier phases are already instrumented.

## What Not To Do

- Do not scale SEO on a client-rendered content architecture.
- Do not generate thin city pages just to hit a page-count target.
- Do not buy traffic before attribution is fixed.
- Do not publish AI-written content without human editing.
- Do not build growth features that are disconnected from product truth.

## Closing Principle

The transcript's core point is correct for this repo: distribution should not be treated as a separate department that starts after the product.

In Settro, distribution is already inside the product:

- the calculator is marketing
- the Studio is marketing
- the referral system is marketing
- the review flow is marketing
- the hosted restaurant surfaces are marketing
- the answer pages are marketing

The right move is not to invent a new growth engine from scratch. It is to turn the existing product surfaces into a coherent, measurable acquisition system.

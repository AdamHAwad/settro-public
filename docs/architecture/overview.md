# Architecture Overview

Settro is organized as a workspace of independent deployable surfaces rather than a single monorepo package. Each project owns its own dependencies, scripts, environment examples, and deployment config.

## Projects

### `settro-app`

The primary production application.

- `src/index.js` starts the Express API.
- `src/routes/` contains webhook and API route handlers for voice, SMS, Facebook, Instagram, Square, Clover, onboarding, studio, campaigns, reviews, privacy, cron, and health.
- `src/services/` contains business logic for state machines, POS clients, messaging, social publishing, order orchestration, campaign services, studio generation, and provider integrations.
- `web/` is a Next.js dashboard/admin/payment application.
- `agency/` is a separate Node service for website/domain automation.
- `supabase/migrations/` stores database migrations.

### `settro-mobile`

The native iOS application.

- `SettroStudioMobile/App/` contains app entry, configuration, and application state.
- `Features/` contains auth, onboarding, subscription, studio flow, generation, review, publish, and supporting screens.
- `Services/` contains API, session, WorkOS, Clover POS, app-state, and haptics services.
- `Models/` and `Design/` hold shared model and UI system code.

### `settro-landing`

The landing and acquisition project.

- `frontend/` is the current React/Vite marketing site with prerendering, sitemap generation, SEO verification, solution pages, owner-question pages, calculator, and public content.
- `src/` is a TypeScript Express API with webhook, auth, simulator, wizard, billing, dashboard, and API routes.
- `docs/` contains current setup/runbook docs and archived SEO/design/history material.

### `settro-mcp`

The public read-only MCP service.

- `src/app.ts` creates the Express app.
- `src/mcp-server.ts` exposes MCP tools.
- `src/tools.ts` implements deterministic prospect-facing tools.
- `src/redirect-token.ts` signs and resolves attribution links.
- `src/ga4.ts` sends GA4 events for MCP link clicks.

## External Systems

The codebase includes integrations with:

- Twilio voice and SMS
- Meta/Facebook/Instagram messaging and social connection flows
- Square POS and payments
- Clover POS and payments
- WorkOS authentication
- Supabase/PostgreSQL
- Redis/BullMQ for webhook queues where configured
- Sentry for error reporting
- OpenRouter/Gemini/Replicate/Kie/Atlas providers for AI and media generation paths
- Stripe/Polar/Resend where used by the relevant application surface

## Behavior Preservation Rule

Reorganization work should not move runtime source files unless imports, package scripts, project settings, and tests are updated in the same change. Documentation moves, ignored generated artifacts, and private-file removals are safe when no runtime references point to those paths.

# Settro App

Primary Settro application: Express backend, POS/order workflows, social and telephony webhooks, Next.js dashboard, and agency automation service.

## Structure

| Path | Purpose |
| --- | --- |
| `src/index.js` | Express API entry point. |
| `src/routes/` | Voice, SMS, Facebook, Instagram, Square, Clover, onboarding, studio, campaigns, review, privacy, cron, health, and webhook admin routes. |
| `src/services/` | State machine, order orchestration, POS clients, social publishing, messaging, campaigns, studio generation, and provider integrations. |
| `src/db/` | Database helpers, schema, seed, and migrations runner. |
| `src/workers/` | Background workers. |
| `web/` | Next.js dashboard/admin/payment application. |
| `agency/` | Separate website/domain automation service. |
| `supabase/migrations/` | Supabase/PostgreSQL migrations. |
| `tests/` | Node unit, integration, and e2e tests. |
| `docs/` | Current and archived project documentation. |

## Runtime Surfaces

The backend mounts these active route groups from `src/index.js`:

- `/voice` and `/sms` for Twilio flows.
- `/facebook` and `/instagram` for Meta messaging flows.
- `/api/square` and `/api/clover` for POS integration flows.
- `/onboarding` for onboarding and website crawl flows.
- `/studio` for studio generation flows.
- `/campaigns` for campaign workflows.
- `/review` for review flows.
- `/privacy` for privacy/data-deletion flows.
- `/cron` for scheduled job endpoints.
- `/health` and `/webhook-admin` for operational checks.

The `web/` app owns dashboard, admin, auth, hosted pay pages, hosted restaurant pages, hosted menu pages, and web API route handlers.

## Environment

Use examples only:

```bash
cp .env.example .env
cp web/.env.local.example web/.env.local
```

Real env files are ignored. Do not commit production values.

## Run

```bash
npm install
npm run dev
```

Run the dashboard:

```bash
npm --prefix web install
npm --prefix web run dev
```

Run agency automation:

```bash
npm --prefix agency install
npm --prefix agency run dev
```

## Validate

```bash
npm run test:unit
npm run test:integration
npm test
npm --prefix web run lint
npm --prefix web run build
```

Playwright e2e tests in `web/` require a reachable app URL through `PLAYWRIGHT_BASE_URL` or `NEXT_PUBLIC_APP_URL`.

## Docs

- `docs/README.md` - project documentation map.
- `docs/architecture/overview.md` - current architecture.
- `docs/integrations/` - POS and external integration notes.
- `docs/runbooks/` - operational runbooks.
- `docs/security/` - security and compliance notes.
- `docs/archive/` - historical material only.

# Settro Landing

Landing, acquisition, SEO/AEO content, and earlier TypeScript API surfaces for Settro.

## Structure

| Path | Purpose |
| --- | --- |
| `frontend/` | Current React/Vite marketing site. Includes sitemap generation, prerendering, SEO verification, owner-question pages, solution pages, calculator, and public content. |
| `src/index.ts` | TypeScript Express API entry point. |
| `src/routes/` | Webhook, API, auth, simulator, wizard, billing, and dashboard routes. |
| `src/services/` | Instagram, LLM, wizard, subscription, state-machine, and lead-scraper services. |
| `src/config/` | Runtime configuration. |
| `src/lib/` | Database and logger helpers. |
| `src/__tests__/` | Jest tests. |
| `docs/` | Current setup, runbooks, integrations, design docs, product notes, and archive. |

## Environment

Use the checked-in example:

```bash
cp .env.example .env
```

Real env files and production env dumps are ignored.

## Run

Backend/API:

```bash
npm install
npm run dev
```

Frontend:

```bash
npm --prefix frontend install
npm --prefix frontend run dev
```

## Validate

```bash
npm run typecheck
npm run build
npm test
npm --prefix frontend run lint
npm --prefix frontend run build
```

The frontend build runs sitemap generation, TypeScript, Vite build, prerendering, SEO output verification, and HTTP verification.

## Docs

- `docs/README.md` - project documentation map.
- `docs/setup/` - setup and deployment docs.
- `docs/runbooks/production.md` - production runbook.
- `docs/design/ui-guidelines.md` - UI guidelines.
- `docs/product/lead-scraper.md` - lead scraper product spec.
- `docs/archive/` - historical plans, old audits, raw SEO research, old integration notes, and status reports.

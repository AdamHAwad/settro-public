# Production Runbook

This runbook covers the `settro-landing` backend and current `frontend` marketing site.

## Services

- Backend API: `src/index.ts`
- Frontend marketing site: `frontend/`
- Database: PostgreSQL/Supabase where API routes require persistence
- Optional cache/queue: Redis where configured

## Health Checks

Backend root:

```bash
curl https://YOUR_BACKEND_HOST/
```

Expected JSON includes:

```json
{
  "name": "Settro API",
  "version": "1.0.0",
  "status": "operational"
}
```

Frontend:

```bash
curl https://YOUR_FRONTEND_HOST/
```

## Pre-Deployment

```bash
npm run typecheck
npm run build
npm test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Deployment

Deploy backend and frontend as separate services. Production environment values should live in the deployment platform.

Backend config:

- `railway.json`
- `nixpacks.toml`

Frontend config:

- `frontend/railway.json`

## Post-Deployment

1. Confirm backend root returns `status: operational`.
2. Confirm the frontend home page returns HTML.
3. Confirm calculator, legal pages, owner-question pages, solution pages, and playbook routes are served by the frontend build output.
4. Check deployment logs for startup errors.
5. Check form, billing, dashboard, wizard, simulator, and webhook routes only in environments configured with the required credentials.

## Rollback

Use the deployment platform's previous deployment rollback, or revert the application commit and redeploy.

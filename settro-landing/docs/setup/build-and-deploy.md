# Build And Deploy

## Backend

```bash
npm install
npm run build
npm start
```

Railway config:

- `railway.json`
- `nixpacks.toml`

## Frontend

```bash
npm --prefix frontend install
npm --prefix frontend run build
npm --prefix frontend run preview
```

The frontend build runs:

1. sitemap generation
2. TypeScript build
3. Vite build
4. prerendering
5. SEO output verification
6. agent HTTP verification

Railway config:

- `frontend/railway.json`

## Pre-Deploy Checks

```bash
npm run typecheck
npm run build
npm test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Environment

Configure production values in the deployment platform, not in tracked files.

Required variables vary by surface. Start from:

- `.env.example`
- `frontend` package scripts and verification scripts

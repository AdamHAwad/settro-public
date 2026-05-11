# Development Setup

This project has two active development surfaces:

- `src/` - TypeScript Express API.
- `frontend/` - React/Vite marketing site.

## Requirements

- Node.js 18 or newer.
- npm 9 or newer.
- PostgreSQL/Supabase if you are exercising database-backed API routes.
- Redis if you are exercising code paths that require it.

## Environment

Create a local env file from the example:

```bash
cp .env.example .env
```

Real `.env` files are ignored. Do not commit production values or env dumps.

## Install

```bash
npm install
npm --prefix frontend install
```

## Run

Backend/API:

```bash
npm run dev
```

Frontend:

```bash
npm --prefix frontend run dev
```

## Useful URLs

| Surface | Default URL |
| --- | --- |
| Backend API | `http://localhost:3000` |
| Frontend | `http://localhost:5173` |

## Validation

```bash
npm run typecheck
npm run build
npm test
npm --prefix frontend run lint
npm --prefix frontend run build
```

The frontend build performs sitemap generation, TypeScript build, Vite build, prerendering, SEO verification, and HTTP verification.

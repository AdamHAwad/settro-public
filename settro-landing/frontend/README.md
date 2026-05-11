# Settro Landing Frontend

React/Vite marketing site for Settro.

## Structure

- `src/App.tsx` - route shell for landing, legal, calculator, owner-question, solution, and playbook pages.
- `src/components/` - landing sections, navigation, modal, attribution bridge, and shared UI.
- `src/content/` - owner-question and solution page content.
- `src/pages/` - route-level page components.
- `src/seo/` - route SEO config, schema builders, manifest, and head management.
- `scripts/` - sitemap generation, prerendering, preview server, SEO verification, IndexNow submission, and agent HTTP verification.
- `public/` - static public assets.

## Run

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The build command runs:

1. `scripts/generate-sitemap.mjs`
2. `tsc -b`
3. `vite build`
4. `scripts/prerender.mjs`
5. `scripts/verify-seo-output.mjs`
6. `scripts/verify-agent-http.mjs`

## Preview

```bash
npm run preview
```

Use `npm run preview:vite` when you need the default Vite preview server.

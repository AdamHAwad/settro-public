# Settro SEO/GEO Baseline Audit

Date: 2026-02-17 (US/Eastern)  
Domain: https://settro.net  
Auditor: Codex using `$seo-geo`

## Commands Run

```bash
# Production audit + headers/content
python3 .agents/skills/seo-geo/scripts/seo_audit.py "https://settro.net"
curl -sSI https://settro.net
curl -sSI https://settro.net/calculator
curl -sSI https://settro.net/privacy
curl -sSI https://settro.net/terms
curl -sSI https://settro.net/robots.txt
curl -sSI https://settro.net/sitemap.xml
curl -sSI https://www.settro.net
curl -sL https://settro.net/robots.txt
curl -sL https://settro.net/sitemap.xml

# Route metadata/schema inspection
curl -sL https://settro.net/
curl -sL https://settro.net/calculator
curl -sL https://settro.net/privacy
curl -sL https://settro.net/terms

# Local deterministic build checks
npm -C frontend run build

# Post-deploy performance checks
npx -y lighthouse https://settro.net --only-categories=performance --emulated-form-factor=mobile --output=json
npx -y lighthouse https://settro.net --only-categories=performance --emulated-form-factor=desktop --output=json
npx -y lighthouse https://settro.net/calculator --only-categories=performance --emulated-form-factor=mobile --output=json
npx -y lighthouse https://settro.net/calculator --only-categories=performance --emulated-form-factor=desktop --output=json
```

## Production Findings (Current Live State)

### P0 (Critical)
- None. Crawl artifacts are live and correctly typed: `robots.txt` (`text/plain`) and `sitemap.xml` (`text/xml`).
- Production home now returns 5 JSON-LD blocks (Organization, WebSite, SoftwareApplication, WebPage, FAQPage).

### P1 (Important)
- `https://www.settro.net` still responds `200` instead of canonical `301` redirect to `https://settro.net/...`.
- DataForSEO account remains API unauthorized (`40100`), blocking Step 2 numeric keyword/backlink completion.

### P2 (Recommended)
- Core Web Vitals target miss remains on production LCP.
  - `/` mobile/desktop LCP: `4.2s / 4.2s`
  - `/calculator` mobile/desktop LCP: `4.2s / 4.3s`
  - CLS: `0` on all measured runs.

## Route Metadata/Schema Verification (Production)
- `/`: unique title/description/canonical/OG/Twitter present; schema includes FAQPage + WebPage + SoftwareApplication.
- `/calculator`: unique title/description/canonical/OG/Twitter present; schema includes WebPage + BreadcrumbList.
- `/privacy`: unique title/description/canonical/OG/Twitter present; schema includes WebPage + BreadcrumbList.
- `/terms`: unique title/description/canonical/OG/Twitter present; schema includes WebPage + BreadcrumbList.

## Gap To Reach 100%
1. Configure Cloudflare canonical redirect: `https://www.settro.net/*` -> `https://settro.net/$1` (301).
2. Replace DataForSEO credentials with API-enabled account and rerun all Step 2 scripts.
3. Run Google Rich Results Test + Schema.org Validator per route and store outputs.
4. Submit sitemap in Google Search Console and Bing Webmaster Tools.
5. Reduce production LCP for `/` and `/calculator` to `< 2.5s`.

import test from "node:test";
import assert from "node:assert/strict";
import {
  applyVerifiedFoodSelection,
  buildActivationImageCandidates,
  classifyLinkCollections,
  extractImageUrlsFromCssValue,
  extractImgCandidatesFromHtml,
  extractJsonLdImageCandidatesFromHtml,
  extractLinkIconCandidatesFromHtml,
  extractMetaImageCandidatesFromHtml,
  extractPictureImageCandidatesFromHtml,
  extractRobotsDirectives,
  filterDiscoveredHtmlPageUrls,
  parseSitemapXml,
  rankAssetCandidates,
  scoreInteriorCandidate,
} from "../../agency/src/website-crawl-parser.js";

test("extractImgCandidatesFromHtml prefers lazy-loaded image sources and resolves relative URLs", () => {
  const html = `
    <img
      alt="Mixed grill platter"
      class="img-responsive lazyload"
      src="https://static.spotapps.co/web/placeholder.png"
      data-src="//static.spotapps.co/spots/f2/6b8689598e4205bcf07522f8d1c41f/full"
    />
    <img
      alt="Gallery dish"
      src="/images/gallery/chicken-plate.jpg"
    />
  `;

  const images = extractImgCandidatesFromHtml(
    html,
    "https://sultanrochester.com/"
  ).map((candidate) => candidate.url);

  assert.deepEqual(images, [
    "https://static.spotapps.co/spots/f2/6b8689598e4205bcf07522f8d1c41f/full",
    "https://sultanrochester.com/images/gallery/chicken-plate.jpg",
  ]);
});

test("buildActivationImageCandidates excludes placeholders and caps food and fallback candidates", () => {
  const activation = buildActivationImageCandidates([
    { url: "https://static.spotapps.co/web/placeholder.png", source: "img" },
    ...Array.from({ length: 70 }, (_, index) => ({
      url: `https://example.com/menu/dish-${index + 1}.jpg`,
      source: "img",
      alt: index < 55 ? "dish hero" : "room photo",
      width: 1200,
      height: 800,
    })),
  ]);

  assert.equal(activation.food_image_candidates.length, 25);
  assert.equal(activation.fallback_image_candidates.length, 25);
  assert.equal(activation.food_image_candidates.includes("https://static.spotapps.co/web/placeholder.png"), false);
  assert.equal(activation.image_scan_summary.food_candidate_count, 25);
  assert.equal(activation.image_scan_summary.fallback_candidate_count, 25);
});

test("buildActivationImageCandidates collapses rendition query variants into one canonical asset choice", () => {
  const activation = buildActivationImageCandidates([
    {
      url: "https://images.squarespace-cdn.com/content/v1/site-id/photo.jpg?format=100w",
      source: "picture_srcset",
      alt: "Dining room",
      pageTitle: "Inside our dining room",
      width: 100,
      height: 60,
    },
    {
      url: "https://images.squarespace-cdn.com/content/v1/site-id/photo.jpg?format=1000w",
      source: "picture_srcset",
      alt: "Dining room",
      pageTitle: "Inside our dining room",
      width: 1000,
      height: 600,
    },
  ]);

  assert.deepEqual(activation.food_image_candidates, [
    "https://images.squarespace-cdn.com/content/v1/site-id/photo.jpg?format=1000w",
  ]);
  assert.equal(activation.image_scan_summary.total_candidates, 1);
});

test("applyVerifiedFoodSelection keeps only AI-verified food hero candidates in order", () => {
  const activation = applyVerifiedFoodSelection(
    {
      food_image_candidates: [
        "https://example.com/pepsi.jpg",
        "https://example.com/display-case.jpg",
        "https://example.com/plated-dish.jpg",
      ],
      fallback_image_candidates: [
        "https://example.com/room.jpg",
      ],
      image_scan_summary: {
        food_candidate_count: 3,
      },
    },
    [
      "https://example.com/plated-dish.jpg",
      "https://example.com/plated-dish.jpg?format=1200w",
    ]
  );

  assert.deepEqual(activation.food_image_candidates, [
    "https://example.com/plated-dish.jpg",
  ]);
  assert.deepEqual(activation.fallback_image_candidates, [
    "https://example.com/room.jpg",
  ]);
  assert.equal(activation.image_scan_summary.food_candidate_count, 1);
});

test("applyVerifiedFoodSelection preserves ranked food candidates when AI verifies none", () => {
  const activation = applyVerifiedFoodSelection(
    {
      food_image_candidates: [
        "https://example.com/dish-1.jpg",
        "https://example.com/dish-2.jpg",
      ],
      fallback_image_candidates: [],
      image_scan_summary: {
        food_candidate_count: 2,
        fallback_candidate_count: 0,
      },
    },
    []
  );

  assert.deepEqual(activation.food_image_candidates, [
    "https://example.com/dish-1.jpg",
    "https://example.com/dish-2.jpg",
  ]);
  assert.deepEqual(activation.fallback_image_candidates, []);
  assert.equal(activation.image_scan_summary.food_candidate_count, 2);
});

test("parseSitemapXml collects sitemap index URLs", () => {
  const parsed = parseSitemapXml(
    `
      <sitemapindex>
        <sitemap><loc>/sitemap-pages.xml</loc></sitemap>
      </sitemapindex>
    `,
    "https://restaurant.example/sitemap.xml"
  );

  assert.deepEqual(parsed.sitemapUrls, [
    "https://restaurant.example/sitemap-pages.xml",
  ]);
  assert.deepEqual(parsed.urls, []);
});

test("parseSitemapXml collects sitemap page URLs", () => {
  const parsed = parseSitemapXml(
    `
      <urlset>
        <url><loc>/</loc></url>
        <url><loc>/menu</loc></url>
      </urlset>
    `,
    "https://restaurant.example/sitemap.xml"
  );

  assert.deepEqual(parsed.urls, [
    "https://restaurant.example/",
    "https://restaurant.example/menu",
  ]);
});

test("extractRobotsDirectives honors disallow rules but still allows the submitted root URL", () => {
  const robots = extractRobotsDirectives(
    `
      User-agent: *
      Disallow: /
      Sitemap: https://restaurant.example/sitemap.xml
    `,
    "https://restaurant.example/robots.txt"
  );

  assert.deepEqual(robots.sitemapUrls, [
    "https://restaurant.example/sitemap.xml",
  ]);
  assert.equal(robots.isAllowed("https://restaurant.example/menu"), false);
  assert.equal(
    robots.isAllowed("https://restaurant.example/", {
      allowSubmittedRoot: true,
      submittedRootUrl: "https://restaurant.example/",
    }),
    true
  );
});

test("filterDiscoveredHtmlPageUrls keeps same registrable-domain HTML pages and drops query variants", () => {
  const urls = filterDiscoveredHtmlPageUrls(
    [
      "/menu",
      "https://cdn.restaurant.example/hero.jpg",
      "https://blog.restaurant.example/menu?day=dinner",
      "https://restaurant.example/menu?day=lunch",
      "https://restaurant.example/menu#section",
      "https://external.example/menu",
    ],
    {
      rootUrl: "https://restaurant.example/",
      exactSubmittedRootUrl: "https://restaurant.example/?ref=owner",
      maxCount: 10,
    }
  );

  assert.deepEqual(urls, [
    "https://restaurant.example/menu",
    "https://blog.restaurant.example/menu",
  ]);
});

test("extractImageUrlsFromCssValue returns normalized background-image URLs", () => {
  const urls = extractImageUrlsFromCssValue(
    "linear-gradient(#000,#111), url('/images/hero.jpg'), url(\"//cdn.example.com/food.png\")",
    "https://restaurant.example/menu"
  );

  assert.deepEqual(urls, [
    "https://restaurant.example/images/hero.jpg",
    "https://cdn.example.com/food.png",
  ]);
});

test("extractPictureImageCandidatesFromHtml expands picture and srcset entries", () => {
  const candidates = extractPictureImageCandidatesFromHtml(
    `
      <picture>
        <source
          srcset="/images/dish-400.jpg 400w, /images/dish-1200.jpg 1200w"
        />
        <img src="/images/dish-fallback.jpg" alt="Dish hero" />
      </picture>
    `,
    "https://restaurant.example/"
  ).map((candidate) => candidate.url);

  assert.deepEqual(candidates, [
    "https://restaurant.example/images/dish-400.jpg",
    "https://restaurant.example/images/dish-1200.jpg",
    "https://restaurant.example/images/dish-fallback.jpg",
  ]);
});

test("extractJsonLdImageCandidatesFromHtml collects nested JSON-LD image and logo fields", () => {
  const candidates = extractJsonLdImageCandidatesFromHtml(
    `
      <script type="application/ld+json">
        {
          "@type": "Restaurant",
          "image": [
            "/images/hero.jpg",
            { "@type": "ImageObject", "url": "/images/gallery.jpg" }
          ],
          "logo": "/images/logo.png"
        }
      </script>
    `,
    "https://restaurant.example/"
  ).map((candidate) => candidate.url);

  assert.deepEqual(candidates, [
    "https://restaurant.example/images/hero.jpg",
    "https://restaurant.example/images/gallery.jpg",
    "https://restaurant.example/images/logo.png",
  ]);
});

test("meta and link-icon extraction cover logo-only sites", () => {
  const html = `
    <head>
      <meta property="og:image" content="/images/brand/hero.jpg" />
      <link rel="icon" href="/favicon.ico" />
      <link rel="apple-touch-icon" href="/images/brand/logo-square.png" />
    </head>
  `;

  const meta = extractMetaImageCandidatesFromHtml(
    html,
    "https://restaurant.example/"
  ).map((candidate) => candidate.url);
  const icons = extractLinkIconCandidatesFromHtml(
    html,
    "https://restaurant.example/"
  ).map((candidate) => candidate.url);

  assert.deepEqual(meta, ["https://restaurant.example/images/brand/hero.jpg"]);
  assert.deepEqual(icons, [
    "https://restaurant.example/favicon.ico",
    "https://restaurant.example/images/brand/logo-square.png",
  ]);
});

test("rankAssetCandidates deterministically prefers logos and food heroes", () => {
  const ranking = rankAssetCandidates([
    {
      url: "https://restaurant.example/assets/logo.svg",
      source: "img",
      alt: "Restaurant logo",
      width: 240,
      height: 120,
    },
    {
      url: "https://restaurant.example/images/hero-platter.jpg",
      source: "css_background",
      className: "homepage-hero",
      width: 1440,
      height: 900,
    },
    {
      url: "https://restaurant.example/favicon.ico",
      source: "link_icon",
      width: 32,
      height: 32,
    },
  ]);

  assert.equal(ranking.topLogo?.url, "https://restaurant.example/assets/logo.svg");
  assert.equal(ranking.topFood?.url, "https://restaurant.example/images/hero-platter.jpg");
  assert.deepEqual(ranking.heroImages, [
    "https://restaurant.example/images/hero-platter.jpg",
  ]);
});

test("scoreInteriorCandidate prefers indoor dining imagery and rejects food heroes and storefronts", () => {
  const interiorScore = scoreInteriorCandidate({
    url: "https://restaurant.example/gallery/dining-room.jpg",
    source: "css_background",
    className: "restaurant interior gallery booth seating",
    pageTitle: "Inside our dining room",
    width: 1400,
    height: 900,
  });
  const foodScore = scoreInteriorCandidate({
    url: "https://restaurant.example/images/pasta-hero.jpg",
    source: "img",
    alt: "Pasta dish hero",
    width: 1400,
    height: 900,
  });
  const exteriorScore = scoreInteriorCandidate({
    url: "https://restaurant.example/images/storefront.jpg",
    source: "img",
    alt: "Restaurant exterior storefront",
    width: 1400,
    height: 900,
  });

  assert.ok(interiorScore > 0);
  assert.ok(interiorScore > foodScore);
  assert.ok(interiorScore > exteriorScore);
});

test("buildActivationImageCandidates keeps activation payload focused on food and fallback candidates", () => {
  const candidates = [
    {
      url: "https://restaurant.example/interior/main-dining.jpg",
      source: "css_background",
      className: "interior dining room booths",
      pageTitle: "Inside our dining room",
      width: 1600,
      height: 1000,
    },
    {
      url: "https://restaurant.example/images/burger.jpg",
      source: "img",
      alt: "Burger plate hero",
      width: 1400,
      height: 900,
    },
  ];

  const ranking = rankAssetCandidates(candidates);
  const activation = buildActivationImageCandidates(candidates);

  assert.equal(ranking.topFood?.url, "https://restaurant.example/images/burger.jpg");
  assert.equal(
    Object.prototype.hasOwnProperty.call(activation, "interior_image_candidates"),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(activation, "default_interior_image_url"),
    false
  );
});

test("classifyLinkCollections tracks gallery and about/location pages for interior escalation", () => {
  const links = classifyLinkCollections(
    [
      { href: "/gallery", text: "Gallery" },
      { href: "/visit-us", text: "Visit us" },
      { href: "/about", text: "Our story" },
    ],
    "https://restaurant.example/"
  );

  assert.deepEqual(links.galleryLinks, ["https://restaurant.example/gallery"]);
  assert.deepEqual(links.aboutLinks, [
    "https://restaurant.example/visit-us",
    "https://restaurant.example/about",
  ]);
});

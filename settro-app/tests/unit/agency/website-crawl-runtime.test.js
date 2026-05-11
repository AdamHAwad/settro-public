import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

describe("Unified website crawl runtime", () => {
  it("pins the agency service to a Playwright-ready Docker runtime", async () => {
    const [dockerfile, packageJson, railwayToml] = await Promise.all([
      readFile("agency/Dockerfile", "utf-8"),
      readFile("agency/package.json", "utf-8"),
      readFile("agency/railway.toml", "utf-8"),
    ]);

    assert.ok(
      dockerfile.includes("apify/actor-node-playwright-chrome:22-1.59.1"),
      "agency Dockerfile should pin the Playwright-ready Apify base image"
    );
    assert.ok(
      packageJson.includes('"crawlee": "3.16.0"'),
      "agency package should pin crawlee"
    );
    assert.ok(
      packageJson.includes('"@crawlee/stagehand": "3.16.0"'),
      "agency package should pin @crawlee/stagehand"
    );
    assert.ok(
      packageJson.includes('"playwright": "1.59.1"'),
      "agency package should pin playwright"
    );
    assert.ok(
      packageJson.includes('"fast-xml-parser": "5.5.10"'),
      "agency package should include fast-xml-parser"
    );
    assert.ok(
      packageJson.includes('"robots-parser": "3.0.1"'),
      "agency package should include robots-parser"
    );
    assert.ok(
      packageJson.includes('"tldts": "7.0.28"'),
      "agency package should include tldts"
    );
    assert.ok(
      railwayToml.includes('builder = "DOCKERFILE"'),
      "agency Railway config should build from the Dockerfile"
    );
  });

  it("makes website generation read persisted crawl results instead of refetching the site", async () => {
    const [brandAssets, rootGenerator] = await Promise.all([
      readFile("agency/src/brand-assets.js", "utf-8"),
      readFile("src/services/website-generator.js", "utf-8"),
    ]);

    assert.ok(
      brandAssets.includes("getLatestSuccessfulCrawlResult"),
      "agency brand-assets reader should load the latest successful crawl result"
    );
    assert.equal(
      brandAssets.includes("fetch("),
      false,
      "agency brand-assets reader should not perform raw website fetches"
    );
    assert.ok(
      rootGenerator.includes("getLatestWebsiteCrawlJob"),
      "root website generator should read the latest crawl job when brand data is missing"
    );
    assert.equal(
      rootGenerator.includes("scrapeWebsite"),
      false,
      "root website generator should not use the legacy website scraper"
    );
  });
});

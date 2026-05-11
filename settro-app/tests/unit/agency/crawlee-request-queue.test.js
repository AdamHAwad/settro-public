import { describe, it } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function runNodeSnippet(source) {
  return execFileAsync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: path.join(process.cwd(), "agency"),
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL || "postgres://example:example@example.com:5432/example",
    },
  });
}

describe("Crawlee request queue isolation", () => {
  it("documents that the default request queue reuses handled requests across runs", async () => {
    const tempPrefix = JSON.stringify(path.join(os.tmpdir(), "settro-crawlee-default-"));
    const snippet = `
      import path from "node:path";
      import os from "node:os";
      import { mkdtemp, rm } from "node:fs/promises";

      const tempDir = await mkdtemp(${tempPrefix});
      process.env.CRAWLEE_STORAGE_DIR = tempDir;

      const { BasicCrawler } = await import("crawlee");

      let handled1 = 0;
      const crawler1 = new BasicCrawler({
        async requestHandler() {
          handled1 += 1;
        },
      });
      await crawler1.run([{ url: "https://example.com/" }]);

      let handled2 = 0;
      const crawler2 = new BasicCrawler({
        async requestHandler() {
          handled2 += 1;
        },
      });
      await crawler2.run([{ url: "https://example.com/" }]);

      console.log(JSON.stringify({ handled1, handled2 }));
      await rm(tempDir, { recursive: true, force: true });
    `;

    const { stdout } = await runNodeSnippet(snippet);
    const lines = stdout.trim().split("\n");
    const result = JSON.parse(lines.at(-1));

    assert.equal(result.handled1, 1);
    assert.equal(result.handled2, 0);
  });

  it("creates a fresh isolated queue so repeated website crawl runs still process the submitted root URL", async () => {
    const tempPrefix = JSON.stringify(path.join(os.tmpdir(), "settro-crawlee-isolated-"));
    const snippet = `
      import path from "node:path";
      import os from "node:os";
      import { mkdtemp, rm } from "node:fs/promises";

      const tempDir = await mkdtemp(${tempPrefix});
      process.env.CRAWLEE_STORAGE_DIR = tempDir;

      const { BasicCrawler } = await import("crawlee");
      const { createFreshWebsiteCrawlRequestQueue } = await import("./src/crawlee-request-queue.js");

      const queue1 = await createFreshWebsiteCrawlRequestQueue("job-123");
      let handled1 = 0;
      const crawler1 = new BasicCrawler({
        requestQueue: queue1,
        async requestHandler() {
          handled1 += 1;
        },
      });
      await crawler1.run([{ url: "https://example.com/" }]);
      await queue1.drop();

      const queue2 = await createFreshWebsiteCrawlRequestQueue("job-123");
      let handled2 = 0;
      const crawler2 = new BasicCrawler({
        requestQueue: queue2,
        async requestHandler() {
          handled2 += 1;
        },
      });
      await crawler2.run([{ url: "https://example.com/" }]);
      await queue2.drop();

      console.log(JSON.stringify({ handled1, handled2 }));
      await rm(tempDir, { recursive: true, force: true });
    `;

    const { stdout } = await runNodeSnippet(snippet);
    const lines = stdout.trim().split("\n");
    const result = JSON.parse(lines.at(-1));

    assert.equal(result.handled1, 1);
    assert.equal(result.handled2, 1);
  });
});

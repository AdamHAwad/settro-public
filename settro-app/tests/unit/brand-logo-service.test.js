import test from "node:test";
import assert from "node:assert/strict";
import {
  __brandLogoTest,
  extractLogoCandidatesFromHtml,
} from "../../src/services/brand-logo-service.js";

test("extractLogoCandidatesFromHtml prefers semantic logo assets over icon assets", () => {
  const html = `
    <html>
      <head>
        <meta property="og:image" content="/images/hero.jpg" />
        <link rel="icon" href="/favicon.ico" />
      </head>
      <body>
        <header>
          <img class="brand-logo" src="/assets/logo-transparent.png" alt="Brand logo" />
        </header>
        <img src="/images/product.jpg" />
      </body>
    </html>
  `;

  const candidates = extractLogoCandidatesFromHtml(
    html,
    "https://example.com"
  );

  assert.ok(candidates.length > 0);
  assert.equal(candidates[0].url, "https://example.com/assets/logo-transparent.png");
});

test("extractLogoCandidatesFromHtml resolves relative URLs against base URL", () => {
  const html = `
    <header>
      <img id="logo" src="../images/logo.webp" alt="logo" />
    </header>
  `;

  const candidates = extractLogoCandidatesFromHtml(
    html,
    "https://menu.example.com/store/home"
  );

  assert.ok(candidates.some((candidate) => candidate.url === "https://menu.example.com/images/logo.webp"));
});

test("extractLogoCandidatesFromHtml filters low-value dummy/tracker assets", () => {
  const html = `
    <html>
      <head>
        <meta property="og:image" content="/images/dummy.png" />
      </head>
      <body>
        <header>
          <img class="brand-logo" src="/assets/chuy-logo.png" alt="logo" />
          <img src="https://example.com/tracker/pixel.png" alt="pixel" />
        </header>
      </body>
    </html>
  `;

  const candidates = extractLogoCandidatesFromHtml(
    html,
    "https://example.com"
  );

  assert.ok(candidates.some((candidate) => candidate.url === "https://example.com/assets/chuy-logo.png"));
  assert.ok(!candidates.some((candidate) => candidate.url.includes("dummy.png")));
  assert.ok(!candidates.some((candidate) => candidate.url.includes("tracker")));
});

test("extractLogoCandidatesFromHtml expands transformed cloudinary URLs and prefers original variant", () => {
  const html = `
    <header>
      <img
        class="brand-logo"
        src="https://res.cloudinary.com/grubhub/image/upload/w_90,h_90,f_auto,fl_lossy,q_100,c_fit/apfnm5gg0ksl7p4otklw"
        alt="logo"
      />
    </header>
  `;

  const candidates = extractLogoCandidatesFromHtml(
    html,
    "https://example.com"
  );

  assert.ok(candidates.some((candidate) => candidate.url.includes("/image/upload/apfnm5gg0ksl7p4otklw")));
  assert.equal(
    candidates[0].url,
    "https://res.cloudinary.com/grubhub/image/upload/apfnm5gg0ksl7p4otklw"
  );
});

test("extractLogoCandidatesFromHtml deprioritizes non-logo whitelabel hero assets", () => {
  const html = `
    <header>
      <img
        class="brand-logo"
        src="https://res.cloudinary.com/grubhub-dev/image/upload/whitelabel/mediterranean_cuisine"
        alt="logo"
      />
    </header>
  `;

  const candidates = extractLogoCandidatesFromHtml(
    html,
    "https://example.com"
  );

  assert.ok(candidates.length > 0);
  assert.ok(candidates[0].score < 35);
});

test("processLogoWithBackgroundRemovalChain uses Nano Banana first when available", async () => {
  const result = await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("original"),
    "image/png",
    {
      chainTimeoutMs: 5000,
      geminiConfig: { stageTimeoutMs: 5000 },
      replicateConfig: { stageTimeoutMs: 5000 },
      withTimeoutFn: async (promise) => promise,
      prepareLogoForProcessingFn: async () => ({
        buffer: Buffer.from("original"),
        contentType: "image/png",
      }),
      nanoUpscaleFn: async () => ({
        buffer: Buffer.from("nano"),
        contentType: "image/png",
      }),
      replicateUpscaleFn: async () => {
        throw new Error("should not be called");
      },
      removeBackgroundWithRemoveBgFn: async ({ imageBuffer }) => ({
        buffer: Buffer.from(`rm-${imageBuffer.toString()}`),
        contentType: "image/png",
      }),
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  assert.equal(result.sourceStage, "nano_banana_remove_bg");
  assert.equal(result.upscalePrimary, "nano_banana");
  assert.equal(result.buffer.toString(), "rm-nano");
});

test("processLogoWithBackgroundRemovalChain falls back to Replicate when Nano Banana fails", async () => {
  const calls = [];
  const result = await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("original"),
    "image/png",
    {
      chainTimeoutMs: 5000,
      geminiConfig: { stageTimeoutMs: 5000 },
      replicateConfig: {
        stageTimeoutMs: 5000,
        upscaleFactor: "x2",
        compressionQuality: 80,
      },
      withTimeoutFn: async (promise) => promise,
      prepareLogoForProcessingFn: async () => ({
        buffer: Buffer.from("original"),
        contentType: "image/png",
      }),
      nanoUpscaleFn: async () => {
        calls.push("nano");
        throw new Error("nano failed");
      },
      replicateUpscaleFn: async () => {
        calls.push("replicate");
        return {
          buffer: Buffer.from("replicate"),
          contentType: "image/png",
        };
      },
      removeBackgroundWithRemoveBgFn: async ({ imageBuffer }) => ({
        buffer: Buffer.from(`rm-${imageBuffer.toString()}`),
        contentType: "image/png",
      }),
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  assert.deepEqual(calls, ["nano", "replicate"]);
  assert.equal(result.sourceStage, "upscaled_remove_bg");
  assert.equal(result.upscalePrimary, "replicate");
  assert.equal(result.buffer.toString(), "rm-replicate");
});

test("processLogoWithBackgroundRemovalChain uses remove.bg on original when both upscalers fail", async () => {
  const result = await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("original"),
    "image/png",
    {
      chainTimeoutMs: 5000,
      geminiConfig: { stageTimeoutMs: 5000 },
      replicateConfig: { stageTimeoutMs: 5000 },
      withTimeoutFn: async (promise) => promise,
      prepareLogoForProcessingFn: async () => ({
        buffer: Buffer.from("original"),
        contentType: "image/png",
      }),
      nanoUpscaleFn: async () => {
        throw new Error("nano failed");
      },
      replicateUpscaleFn: async () => {
        throw new Error("replicate failed");
      },
      removeBackgroundWithRemoveBgFn: async ({ imageBuffer }) => ({
        buffer: Buffer.from(`rm-${imageBuffer.toString()}`),
        contentType: "image/png",
      }),
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  assert.equal(result.sourceStage, "remove_bg");
  assert.equal(result.upscalePrimary, "original");
  assert.equal(result.buffer.toString(), "rm-original");
});

test("processLogoWithBackgroundRemovalChain retries remove.bg on original after processed-source failure", async () => {
  let removeBgCalls = 0;
  const result = await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("original"),
    "image/png",
    {
      chainTimeoutMs: 5000,
      geminiConfig: { stageTimeoutMs: 5000 },
      replicateConfig: { stageTimeoutMs: 5000 },
      withTimeoutFn: async (promise) => promise,
      prepareLogoForProcessingFn: async () => ({
        buffer: Buffer.from("original"),
        contentType: "image/png",
      }),
      nanoUpscaleFn: async () => ({
        buffer: Buffer.from("nano"),
        contentType: "image/png",
      }),
      replicateUpscaleFn: async () => {
        throw new Error("should not be called");
      },
      removeBackgroundWithRemoveBgFn: async ({ imageBuffer }) => {
        removeBgCalls += 1;
        const value = imageBuffer.toString();
        if (value === "nano") {
          throw new Error("remove.bg failed on processed source");
        }
        return {
          buffer: Buffer.from("rm-original"),
          contentType: "image/png",
        };
      },
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  assert.equal(removeBgCalls, 2);
  assert.equal(result.sourceStage, "remove_bg");
  assert.equal(result.upscalePrimary, "nano_banana");
  assert.equal(result.buffer.toString(), "rm-original");
});

test("processLogoWithBackgroundRemovalChain falls back to original when all stages fail", async () => {
  const result = await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("original"),
    "image/png",
    {
      chainTimeoutMs: 5000,
      geminiConfig: { stageTimeoutMs: 5000 },
      replicateConfig: { stageTimeoutMs: 5000 },
      withTimeoutFn: async (promise) => promise,
      prepareLogoForProcessingFn: async () => ({
        buffer: Buffer.from("original"),
        contentType: "image/png",
      }),
      nanoUpscaleFn: async () => ({
        buffer: Buffer.from("nano"),
        contentType: "image/png",
      }),
      replicateUpscaleFn: async () => {
        throw new Error("should not be called");
      },
      removeBackgroundWithRemoveBgFn: async () => {
        throw new Error("remove.bg failed");
      },
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  assert.equal(result.sourceStage, "original");
  assert.equal(result.upscalePrimary, "nano_banana");
  assert.equal(result.buffer.toString(), "original");
});

test("processLogoWithBackgroundRemovalChain reserves fallback timeout budget", async () => {
  const timeoutCalls = [];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  await __brandLogoTest.processLogoWithBackgroundRemovalChain(
    Buffer.from("orig"),
    "image/png",
    {
      chainTimeoutMs: 15,
      geminiConfig: { stageTimeoutMs: 15 },
      replicateConfig: { stageTimeoutMs: 15, upscaleFactor: "x2", compressionQuality: 80 },
      removeBgTimeoutMs: 15,
      prepareLogoForProcessingFn: async () => ({ buffer: Buffer.from("orig"), contentType: "image/png" }),
      withTimeoutFn: async (promise, timeoutMs, label) => {
        timeoutCalls.push({ label, timeoutMs });
        return promise;
      },
      nanoUpscaleFn: async () => {
        await sleep(14);
        throw new Error("nano fails");
      },
      replicateUpscaleFn: async () => {
        throw new Error("replicate fails");
      },
      removeBackgroundWithRemoveBgFn: async () => ({
        buffer: Buffer.from("orig"),
        contentType: "image/png",
      }),
      ensureImageIsUsableForOverlayFn: async () => {},
    }
  );

  const nanoTimeout = timeoutCalls.find((entry) => entry.label.includes("Nano Banana"));
  const replicateTimeout = timeoutCalls.find((entry) => entry.label.includes("Replicate"));
  const removeBgTimeout = timeoutCalls.find((entry) => entry.label.includes("remove.bg background removal stage"));

  assert.ok(nanoTimeout);
  assert.ok(replicateTimeout);
  assert.ok(removeBgTimeout);
  assert.ok(nanoTimeout.timeoutMs >= 30);
  assert.ok(replicateTimeout.timeoutMs >= 15);
  assert.ok(removeBgTimeout.timeoutMs >= 15);
});

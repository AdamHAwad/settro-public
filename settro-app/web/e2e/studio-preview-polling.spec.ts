import path from "node:path";
import { test, expect } from "@playwright/test";

const TEST_EMAIL = process.env.SETTRO_SHARED_EMAIL;
const TEST_PASSWORD = process.env.SETTRO_SHARED_PASSWORD;

const VIDEO_FIXTURE_PATH = path.resolve(
  process.cwd(),
  "..",
  "deliverables",
  "settro-clover-promo.mp4"
);

function buildProject(previewSignature: string) {
  return {
    id: "project-preview-refresh",
    restaurant_id: "restaurant-preview-refresh",
    created_by: "user-preview-refresh",
    input_image_path: "restaurant-preview-refresh/project-preview-refresh/input.jpg",
    input_image_url: "/assets/default-hero.jpg",
    template_id: "cinematic_close_up",
    caption: "Polling preview regression",
    selected_channels: ["instagram"],
    status: "generating",
    last_generation_id: "generation-preview-refresh",
    created_at: "2026-03-16T14:00:00.000Z",
    updated_at: "2026-03-16T14:00:00.000Z",
    last_generation: {
      id: "generation-preview-refresh",
      project_id: "project-preview-refresh",
      restaurant_id: "restaurant-preview-refresh",
      provider: "runway",
      model_alias: "seedance_latest",
      resolved_model_id: "seedance-v1",
      external_task_id: "task-preview-refresh",
      status: "succeeded",
      source_video_path: "restaurant-preview-refresh/project-preview-refresh/video.mp4",
      failure_code: null,
      failure_message: null,
      started_at: "2026-03-16T14:00:00.000Z",
      completed_at: "2026-03-16T14:00:00.000Z",
      created_at: "2026-03-16T14:00:00.000Z",
    },
    publications: [],
    preview_video_url: `/__test-video.mp4?signature=${previewSignature}`,
    channel_connections: {
      instagram: true,
      facebook: false,
    },
  };
}

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.fill('input[name="email"]', TEST_EMAIL || "");
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('input[name="password"]');
  await page.fill('input[name="password"]', TEST_PASSWORD || "");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL("/dashboard", { timeout: 15000 });
}

test.describe("Studio preview polling", () => {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, "requires shared local login credentials");

  test("keeps the current playback position when polling returns a new signed URL for the same video", async ({
    page,
  }) => {
    let projectsRequestCount = 0;
    let releaseSecondProjectsResponse = () => {};
    const secondProjectsResponseGate = new Promise<void>((resolve) => {
      releaseSecondProjectsResponse = () => resolve();
    });
    let resolveSecondProjectsResponseApplied = () => {};
    const secondProjectsResponseApplied = new Promise<void>((resolve) => {
      resolveSecondProjectsResponseApplied = () => resolve();
    });

    await page.addInitScript(() => {
      const nativeSetInterval = window.setInterval.bind(window);
      window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
        const normalizedTimeout = timeout === 8000 ? 1500 : timeout;
        return nativeSetInterval(handler, normalizedTimeout, ...args);
      }) as typeof window.setInterval;
    });

    await page.route("**/__test-video.mp4?**", async (route) => {
      await route.fulfill({
        path: VIDEO_FIXTURE_PATH,
        contentType: "video/mp4",
      });
    });

    await page.route("**/api/studio/projects", async (route) => {
      projectsRequestCount += 1;
      const previewSignature = projectsRequestCount > 1 ? "second" : "first";
      if (projectsRequestCount === 2) {
        await secondProjectsResponseGate;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          projects: [buildProject(previewSignature)],
          quota: {
            weeklyCap: 10,
            used: 1,
            remaining: 9,
            resetAt: "2026-03-23T14:00:00.000Z",
            plan: "pro",
          },
        }),
      });

      if (projectsRequestCount === 2) {
        resolveSecondProjectsResponseApplied();
      }
    });

    await login(page);
    await page.goto("/studio");

    await page.getByRole("button", { name: /Polling preview regression/i }).click();

    const video = page.locator("video");
    await expect(video).toBeVisible();
    await page.waitForFunction(() => {
      const element = document.querySelector("video") as HTMLVideoElement | null;
      return Boolean(element && element.readyState >= 1);
    });

    await expect.poll(() => projectsRequestCount).toBeGreaterThan(1);
    const initialSrc = await video.getAttribute("src");
    expect(initialSrc).toContain("signature=first");
    releaseSecondProjectsResponse();
    await secondProjectsResponseApplied;
    await page.waitForTimeout(250);

    expect(await video.getAttribute("src")).toBe(initialSrc);
  });
});

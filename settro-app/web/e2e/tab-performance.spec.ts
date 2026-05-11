import { expect, type Locator, type Page, test } from "@playwright/test";

test.setTimeout(180_000);

const TEST_EMAIL = process.env.PW_TEST_EMAIL || "";
const TEST_PASSWORD = process.env.PW_TEST_PASSWORD || "";

const hasAuthCredentials = Boolean(TEST_EMAIL && TEST_PASSWORD);

async function login(page: Page) {
  test.skip(!hasAuthCredentials, "PW_TEST_EMAIL and PW_TEST_PASSWORD are required for authenticated tab tests");
  await page.goto("/login");
  await page.fill('input[placeholder="you@restaurant.com"]', TEST_EMAIL);
  await page.fill('input[placeholder="Enter your password"]', TEST_PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 15_000 });
}

async function maxBlankBodyMs(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const container = document.querySelector(
      "main .flex-1.px-6.py-6"
    ) as HTMLElement | null;

    if (!container) {
      return 1_500;
    }

    const start = performance.now();
    let blankStart: number | null = null;
    let maxBlank = 0;

    while (performance.now() - start < 1_500) {
      const hasVisibleContent = Array.from(container.children).some((child) => {
        if (!(child instanceof HTMLElement)) return false;
        const style = window.getComputedStyle(child);
        const rect = child.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      });

      const now = performance.now();
      if (!hasVisibleContent) {
        if (blankStart === null) {
          blankStart = now;
        }
      } else if (blankStart !== null) {
        maxBlank = Math.max(maxBlank, now - blankStart);
        blankStart = null;
      }

      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    }

    if (blankStart !== null) {
      maxBlank = Math.max(maxBlank, performance.now() - blankStart);
    }

    return maxBlank;
  });
}

function p75(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.floor((sorted.length - 1) * 0.75);
  return sorted[index] || 0;
}

interface DashboardTab {
  name: string;
  href: string;
  ready: (page: Page) => Locator;
}

const tabs: DashboardTab[] = [
  {
    name: "Overview",
    href: "/dashboard",
    ready: (page) => page.getByText(/Your restaurant's performance/i),
  },
  {
    name: "Conversations",
    href: "/conversations",
    ready: (page) => page.locator('h1:has-text("Conversations")'),
  },
  {
    name: "Campaigns",
    href: "/campaigns",
    ready: (page) => page.locator('h1:has-text("Campaigns")'),
  },
  {
    name: "Customers",
    href: "/customers",
    ready: (page) => page.locator('h1:has-text("Customers")'),
  },
  {
    name: "Settings",
    href: "/settings",
    ready: (page) => page.locator('h1:has-text("Settings")'),
  },
  {
    name: "Menu",
    href: "/menu",
    ready: (page) => page.locator('h1:has-text("Menu")'),
  },
  {
    name: "Referrals",
    href: "/referrals",
    ready: (page) => page.locator('h1:has-text("Referral Program")'),
  },
  {
    name: "Phone",
    href: "/phone",
    ready: (page) => page.locator('h1:has-text("Phone Settings"), h1:has-text("Unlock Phone Features")'),
  },
  {
    name: "Studio",
    href: "/studio",
    ready: (page) => page.locator('h1:has-text("Reels Studio")'),
  },
];

async function navigateToTab(page: Page, tab: DashboardTab) {
  const startedAt = Date.now();

  await page.click(`nav a:has-text("${tab.name}")`);
  await expect(page).toHaveURL(new RegExp(`${tab.href}(?:\\?|$)`), {
    timeout: 15_000,
  });
  await expect(tab.ready(page).first()).toBeVisible({ timeout: 20_000 });

  const contentReadyMs = Date.now() - startedAt;
  const blankMs = await maxBlankBodyMs(page);

  return { contentReadyMs, blankMs };
}

test.describe("Dashboard tab performance", () => {
  test("cold + repeat + post-expiry tab navigation remains responsive", async ({ page }) => {
    await login(page);

    const coldTimes: number[] = [];
    const repeatTimes: number[] = [];

    for (const tab of tabs) {
      const { contentReadyMs, blankMs } = await navigateToTab(page, tab);
      coldTimes.push(contentReadyMs);
      expect(blankMs).toBeLessThan(100);
    }

    for (const tab of tabs.slice(1)) {
      await navigateToTab(page, tabs[0]);
      const { contentReadyMs, blankMs } = await navigateToTab(page, tab);
      repeatTimes.push(contentReadyMs);
      expect(blankMs).toBeLessThan(100);
    }

    await navigateToTab(page, tabs[0]);
    await navigateToTab(page, tabs[2]);
    await page.waitForTimeout(46_000);
    await navigateToTab(page, tabs[0]);
    const expiredResult = await navigateToTab(page, tabs[2]);
    expect(expiredResult.blankMs).toBeLessThan(100);

    const coldP75 = p75(coldTimes);
    const repeatP75 = p75(repeatTimes);

    expect.soft(coldP75).toBeLessThanOrEqual(450);
    expect.soft(repeatP75).toBeLessThanOrEqual(200);
  });
});

test.describe("Phone API contract", () => {
  test("GET and PATCH require authentication", async ({ request }) => {
    const getResponse = await request.get("/api/phone");
    expect(getResponse.status()).toBe(401);

    const patchResponse = await request.patch("/api/phone", {
      data: { primary_forward_number: "+15555550123" },
    });
    expect(patchResponse.status()).toBe(401);
  });

  test("PATCH validates payload shape for authenticated session", async ({ page }) => {
    await login(page);

    const response = await page.context().request.patch("/api/phone", {
      data: { primary_forward_number: 12345 },
    });

    expect(response.status()).toBe(400);
    const payload = await response.json();
    expect(payload.error).toContain("primary_forward_number");
  });
});

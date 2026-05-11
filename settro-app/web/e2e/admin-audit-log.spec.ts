import { test, expect } from "@playwright/test";

const ADMIN_USERNAME = process.env.TEST_ADMIN_USERNAME || process.env.ADMIN_USERNAME || "";
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "";

// Helper function to login as admin
async function loginAsAdmin(page: import("@playwright/test").Page) {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, "TEST_ADMIN_USERNAME and TEST_ADMIN_PASSWORD are required for admin e2e tests");

  await page.goto("/admin/login");
  await page.fill('input[id="username"]', ADMIN_USERNAME);
  await page.fill('input[id="password"]', ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("/admin", { timeout: 10000 });
}

test.describe("Admin Audit Log", () => {
  test.describe("Audit Log Page", () => {
    test.beforeEach(async ({ page }) => {
      await loginAsAdmin(page);
      await page.goto("/admin/audit-log");
    });

    test("should display audit log header", async ({ page }) => {
      await expect(
        page.locator('h1:has-text("Security Audit Log")')
      ).toBeVisible();
      await expect(
        page.locator("text=Track all admin actions for security and compliance")
      ).toBeVisible();
    });

    test("should display action type filter", async ({ page }) => {
      const actionFilter = page.locator('select[name="action"]');
      await expect(actionFilter).toBeVisible();

      // Check filter has correct options
      await expect(actionFilter).toHaveValue("all");
      await actionFilter.selectOption("login");
      await expect(actionFilter).toHaveValue("login");
      await actionFilter.selectOption("login_failed");
      await expect(actionFilter).toHaveValue("login_failed");
      await actionFilter.selectOption("account_create");
      await expect(actionFilter).toHaveValue("account_create");
    });

    test("should display admin user filter", async ({ page }) => {
      const adminFilter = page.locator('select[name="admin"]');
      await expect(adminFilter).toBeVisible();
      await expect(adminFilter).toHaveValue("");
    });

    test("should display log count", async ({ page }) => {
      await expect(page.locator("text=Showing")).toBeVisible();
      await expect(page.locator("text=log(s)")).toBeVisible();
    });

    test("should display security notice", async ({ page }) => {
      await expect(
        page.locator('h3:has-text("About Audit Logging")')
      ).toBeVisible();
      await expect(
        page.locator(
          "text=All admin login attempts (successful and failed) are recorded"
        )
      ).toBeVisible();
      await expect(
        page.locator("text=Logs include IP address and user agent")
      ).toBeVisible();
    });

    test("should show login entry after logging in", async ({ page }) => {
      // The login we just did should appear in the audit log
      await expect(page.locator("text=Login")).toBeVisible();
    });

    test("should filter by action type", async ({ page }) => {
      const actionFilter = page.locator('select[name="action"]');

      // Filter by login
      await actionFilter.selectOption("login");
      await page.waitForURL(/action=login/);

      // Should only show login actions
      const loginEntries = await page.locator("text=Login").count();
      expect(loginEntries).toBeGreaterThan(0);
    });
  });

  test.describe("Audit Log Navigation", () => {
    test.beforeEach(async ({ page }) => {
      await loginAsAdmin(page);
    });

    test("should show Audit Log in sidebar navigation", async ({ page }) => {
      await expect(page.locator('nav a:has-text("Audit Log")')).toBeVisible();
    });

    test("should navigate to audit log page from sidebar", async ({ page }) => {
      await page.click('nav a:has-text("Audit Log")');
      await page.waitForURL("/admin/audit-log");
      await expect(
        page.locator('h1:has-text("Security Audit Log")')
      ).toBeVisible();
    });
  });

  test.describe("Audit Log Records Actions", () => {
    test("should record failed login attempt", async ({ page }) => {
      // Try to login with wrong credentials
      await page.goto("/admin/login");
      await page.fill('input[id="username"]', "wronguser");
      await page.fill('input[id="password"]', "wrongpass");
      await page.click('button[type="submit"]');

      // Wait for error message
      await expect(page.locator("text=Invalid credentials")).toBeVisible();

      // Now login correctly
      await page.fill('input[id="username"]', ADMIN_USERNAME);
      await page.fill('input[id="password"]', ADMIN_PASSWORD);
      await page.click('button[type="submit"]');
      await page.waitForURL("/admin", { timeout: 10000 });

      // Go to audit log
      await page.goto("/admin/audit-log");

      // Filter by failed logins
      const actionFilter = page.locator('select[name="action"]');
      await actionFilter.selectOption("login_failed");
      await page.waitForURL(/action=login_failed/);

      // Should show the failed login attempt
      await expect(page.locator("text=Login Failed")).toBeVisible();
    });

    test("should record logout action", async ({ page }) => {
      await loginAsAdmin(page);

      // Logout
      await page.click('button:has-text("Sign out")');
      await page.waitForURL("/admin/login");

      // Login again
      await loginAsAdmin(page);

      // Go to audit log
      await page.goto("/admin/audit-log");

      // Filter by logout
      const actionFilter = page.locator('select[name="action"]');
      await actionFilter.selectOption("logout");
      await page.waitForURL(/action=logout/);

      // Should show the logout action
      await expect(page.locator("text=Logout")).toBeVisible();
    });
  });
});

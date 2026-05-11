import { test, expect } from "@playwright/test";

const ADMIN_USERNAME = process.env.TEST_ADMIN_USERNAME || "";
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || "";

// Helper function to login to admin
async function adminLogin(
  page: import("@playwright/test").Page,
  totpCode?: string
) {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, "TEST_ADMIN_USERNAME and TEST_ADMIN_PASSWORD are required for admin e2e tests");

  await page.goto("/admin/login");
  await page.fill('input[id="username"]', ADMIN_USERNAME);
  await page.fill('input[id="password"]', ADMIN_PASSWORD);
  await page.click('button[type="submit"]');

  // If 2FA is required, enter the code
  if (totpCode) {
    await page.waitForSelector('input[id="totpCode"]', { timeout: 5000 });
    await page.fill('input[id="totpCode"]', totpCode);
    await page.click('button[type="submit"]');
  }
}

// Helper to check if admin 2FA endpoints are deployed
async function is2FADeployed(
  request: import("@playwright/test").APIRequestContext
): Promise<boolean> {
  const response = await request.get("/api/admin/2fa/status");
  // If we get 401 with JSON, the endpoint exists
  const contentType = response.headers()["content-type"] || "";
  return contentType.includes("application/json");
}

test.describe("Admin 2FA API Endpoints", () => {
  test("2FA status endpoint returns 401 for unauthenticated request", async ({
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    const response = await request.get("/api/admin/2fa/status");
    expect(response.status()).toBe(401);

    const body = await response.json();
    expect(body.error).toBe("Unauthorized");
  });

  test("2FA setup endpoint returns 401 for unauthenticated request", async ({
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    const response = await request.post("/api/admin/2fa/setup");
    expect(response.status()).toBe(401);

    const body = await response.json();
    expect(body.error).toBe("Unauthorized");
  });

  test("2FA enable endpoint returns 401 for unauthenticated request", async ({
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    const response = await request.post("/api/admin/2fa/enable", {
      data: { code: "123456" },
    });
    expect(response.status()).toBe(401);

    const body = await response.json();
    expect(body.error).toBe("Unauthorized");
  });

  test("2FA disable endpoint returns 401 for unauthenticated request", async ({
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    const response = await request.post("/api/admin/2fa/disable", {
      data: { password: "wrongpassword" },
    });
    expect(response.status()).toBe(401);

    const body = await response.json();
    expect(body.error).toBe("Unauthorized");
  });
});

test.describe("Admin 2FA Status - Authenticated", () => {
  test("2FA status endpoint returns status for authenticated admin", async ({
    page,
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Get cookies from browser context
    const cookies = await page.context().cookies();
    const cookieHeader = cookies
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    const response = await request.get("/api/admin/2fa/status", {
      headers: {
        Cookie: cookieHeader,
      },
    });

    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toHaveProperty("enabled");
    expect(typeof body.enabled).toBe("boolean");
  });
});

test.describe("Admin 2FA Enable Code Validation", () => {
  test("2FA enable endpoint validates code format", async ({
    page,
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Get cookies from browser context
    const cookies = await page.context().cookies();
    const cookieHeader = cookies
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    // Test with invalid code format (too short)
    const response = await request.post("/api/admin/2fa/enable", {
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/json",
      },
      data: { code: "123" },
    });

    expect(response.status()).toBe(400);

    const body = await response.json();
    expect(body.error).toContain("Invalid");
  });

  test("2FA enable endpoint requires code parameter", async ({
    page,
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Get cookies from browser context
    const cookies = await page.context().cookies();
    const cookieHeader = cookies
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    // Test without code
    const response = await request.post("/api/admin/2fa/enable", {
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/json",
      },
      data: {},
    });

    expect(response.status()).toBe(400);

    const body = await response.json();
    expect(body.error).toBe("Verification code is required");
  });
});

test.describe("Admin Security Page UI", () => {
  test("Security page is accessible to authenticated admin", async ({
    page,
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Navigate to security page
    await page.goto("/admin/security");
    await page.waitForLoadState("networkidle");

    // Check that security page loaded
    await expect(page.locator("h1")).toContainText("Security Settings");

    // Check for 2FA card
    await expect(
      page.locator("text=Two-Factor Authentication")
    ).toBeVisible();
  });

  test("Security page shows 2FA status badge", async ({ page, request }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Navigate to security page
    await page.goto("/admin/security");
    await page.waitForLoadState("networkidle");

    // Check for status badge (either Enabled or Disabled)
    const enabledBadge = page.locator("span.badge:has-text('Enabled')");
    const disabledBadge = page.locator("span.badge:has-text('Disabled')");

    const isEnabled = await enabledBadge.isVisible().catch(() => false);
    const isDisabled = await disabledBadge.isVisible().catch(() => false);

    expect(isEnabled || isDisabled).toBe(true);
  });

  test("Security page is accessible from sidebar", async ({ page, request }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Find and click security link in sidebar
    const securityLink = page.locator('nav a[href="/admin/security"]');
    await expect(securityLink).toBeVisible();
    await securityLink.click();

    // Verify we're on security page
    await page.waitForURL("/admin/security");
    await expect(page.locator("h1")).toContainText("Security Settings");
  });
});

test.describe("Admin Login with 2FA", () => {
  test("Login page shows 2FA input when required", async ({ page, request }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // First check if 2FA is enabled by trying to login
    await page.goto("/admin/login");
    await page.fill('input[id="username"]', ADMIN_USERNAME);
    await page.fill('input[id="password"]', ADMIN_PASSWORD);
    await page.click('button[type="submit"]');

    // Wait for response
    await page.waitForTimeout(2000);

    // If 2FA is enabled, we should see the TOTP input
    const totpInput = page.locator('input[id="totpCode"]');
    const is2FARequired = await totpInput.isVisible().catch(() => false);

    if (is2FARequired) {
      // Verify the 2FA step UI
      await expect(
        page.locator("text=Two-factor authentication is enabled")
      ).toBeVisible();
      await expect(totpInput).toBeVisible();
      await expect(page.locator('button:has-text("Verify")')).toBeVisible();
      await expect(page.locator('button:has-text("Back to login")')).toBeVisible();
    }
    // If 2FA is not enabled, we should have been redirected to /admin
    // This is still a valid scenario
  });

  test("Login fails with invalid 2FA code", async ({ page, request }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    await page.goto("/admin/login");
    await page.fill('input[id="username"]', ADMIN_USERNAME);
    await page.fill('input[id="password"]', ADMIN_PASSWORD);
    await page.click('button[type="submit"]');

    // Wait for response
    await page.waitForTimeout(2000);

    // Check if 2FA is required
    const totpInput = page.locator('input[id="totpCode"]');
    const is2FARequired = await totpInput.isVisible().catch(() => false);

    if (is2FARequired) {
      // Try with invalid code
      await page.fill('input[id="totpCode"]', "000000");
      await page.click('button[type="submit"]');

      // Should show error
      await page.waitForTimeout(2000);
      await expect(page.locator("text=Invalid 2FA code")).toBeVisible();
    }
  });
});

test.describe("Admin 2FA Disable Validation", () => {
  test("2FA disable endpoint requires password", async ({ page, request }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Get cookies from browser context
    const cookies = await page.context().cookies();
    const cookieHeader = cookies
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    // Test without password
    const response = await request.post("/api/admin/2fa/disable", {
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/json",
      },
      data: {},
    });

    expect(response.status()).toBe(400);

    const body = await response.json();
    expect(body.error).toBe("Password is required to disable 2FA");
  });

  test("2FA disable endpoint rejects wrong password", async ({
    page,
    request,
  }) => {
    const isDeployed = await is2FADeployed(request);
    test.skip(!isDeployed, "Admin 2FA feature not yet deployed");

    // Login to admin
    await adminLogin(page);
    await page.waitForURL("/admin", { timeout: 10000 });

    // Get cookies from browser context
    const cookies = await page.context().cookies();
    const cookieHeader = cookies
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    // Test with wrong password
    const response = await request.post("/api/admin/2fa/disable", {
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/json",
      },
      data: { password: "wrongpassword123" },
    });

    // Will be 401 if password is wrong, or 400 if 2FA not enabled
    expect([400, 401]).toContain(response.status());
  });
});

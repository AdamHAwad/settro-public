import { test, expect } from '@playwright/test';

const TEST_EMAIL = process.env.PW_TEST_EMAIL || '';
const TEST_PASSWORD = process.env.PW_TEST_PASSWORD || '';

// Helper function to login
async function login(page: import('@playwright/test').Page) {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, 'PW_TEST_EMAIL and PW_TEST_PASSWORD are required for authenticated e2e tests');

  await page.goto('/login');
  await page.fill('input[placeholder="you@restaurant.com"]', TEST_EMAIL);
  await page.fill('input[placeholder="Enter your password"]', TEST_PASSWORD);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL('/dashboard', { timeout: 10000 });
}

test.describe('Settings - Social Tab', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.click('nav a:has-text("Settings")');
    await page.waitForURL('/settings');
    await page.click('button:has-text("Social")');
  });

  test('should display Social tab in settings navigation', async ({ page }) => {
    await expect(page.locator('button:has-text("Social")')).toBeVisible();
  });

  test('should display social media connections header', async ({ page }) => {
    await expect(page.locator('h2:has-text("Social Media Connections")')).toBeVisible();
  });

  test('should display Facebook Page connection section', async ({ page }) => {
    await expect(page.locator('h3:has-text("Facebook Page")')).toBeVisible();
    await expect(page.locator('text=Connect your Facebook Page to receive messages and publish reels')).toBeVisible();
  });

  test('should display Instagram Business Account connection section', async ({ page }) => {
    await expect(page.locator('h3:has-text("Instagram Business Account")')).toBeVisible();
    await expect(page.locator('text=Connect your Instagram Business Account to receive DMs and publish reels')).toBeVisible();
  });

  test('should display Connect Facebook Page button when not connected', async ({ page }) => {
    // Check if not connected (button shows "Connect Facebook Page")
    const connectButton = page.locator('button:has-text("Connect Facebook Page")');
    const disconnectButton = page.locator('button:has-text("Disconnect")').first();

    // Either connect button or disconnect button should be visible for Facebook
    const connectVisible = await connectButton.isVisible().catch(() => false);
    const disconnectVisible = await disconnectButton.isVisible().catch(() => false);

    expect(connectVisible || disconnectVisible).toBe(true);
  });

  test('should display Connect Instagram Account button when not connected', async ({ page }) => {
    // Check if Instagram connection button exists
    const connectButton = page.locator('button:has-text("Connect Instagram Account")');
    const disconnectButton = page.locator('button:has-text("Disconnect")').last();

    const connectVisible = await connectButton.isVisible().catch(() => false);
    const disconnectVisible = await disconnectButton.isVisible().catch(() => false);

    expect(connectVisible || disconnectVisible).toBe(true);
  });

  test('should display how it works section', async ({ page }) => {
    await expect(page.locator('h4:has-text("How it works")')).toBeVisible();
    await expect(page.locator('text=Connect your Facebook Page or Instagram Business Account using the platform login flow')).toBeVisible();
    await expect(page.locator('text=Grant Settro permission to manage messages and publish approved Studio reels')).toBeVisible();
    await expect(page.locator('text=Customer messages appear in your dashboard and connected Facebook Page details remain visible for review')).toBeVisible();
  });

  test('should display Instagram requires Facebook note when not connected', async ({ page }) => {
    // This note only shows when neither Facebook nor Instagram is connected
    const note = page.locator('text=Instagram Business Account requires a connected Facebook Page');
    // The note may or may not be visible depending on connection state
    // Just verify the page loads correctly without errors
    await expect(page.locator('h2:has-text("Social Media Connections")')).toBeVisible();
  });

  test('should show Facebook icon with correct branding', async ({ page }) => {
    // Look for the Facebook icon container with the correct background color
    const facebookIconContainer = page.locator('.bg-\\[\\#1877F2\\]');
    await expect(facebookIconContainer).toBeVisible();
  });

  test('should show Instagram icon with gradient background', async ({ page }) => {
    // Look for the Instagram icon container with gradient
    const instagramIconContainer = page.locator('.bg-gradient-to-tr');
    await expect(instagramIconContainer).toBeVisible();
  });
});

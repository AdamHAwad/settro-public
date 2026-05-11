import { test, expect } from '@playwright/test';

test.describe('Settro Logo', () => {
  test.describe('Auth Pages', () => {
    test('should display Settro logo on login page', async ({ page }) => {
      await page.goto('/login?error=auth_callback_error');

      // Check that the Settro logo image is visible
      const logo = page.locator('img[alt="Settro"]').first();
      await expect(logo).toBeVisible();

      // Verify it's using the correct source
      await expect(logo).toHaveAttribute('src', /final-logo-white\.svg/);

      // Verify the brand name is displayed
      await expect(page.locator('text=Settro')).toBeVisible();
    });

    test('register page should redirect to hosted signup', async ({ page }) => {
      await page.goto('/register');

      await expect(page).toHaveURL(/\/auth\/start\?mode=signup/);
    });
  });

  test.describe('Admin Pages', () => {
    test('should display Settro logo on admin login page', async ({ page }) => {
      await page.goto('/admin/login');

      // Check that the Settro logo image is visible
      const logo = page.locator('img[alt="Settro"]').first();
      await expect(logo).toBeVisible();

      // Verify it's using the correct source
      await expect(logo).toHaveAttribute('src', /final-logo-white\.svg/);

      // Verify the brand name is displayed
      await expect(page.locator('text=Settro Admin')).toBeVisible();
    });
  });
});

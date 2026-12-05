import { expect, test } from '@playwright/test';

test.describe('Signing in', () => {
  test('a signed-out visitor is sent to sign in', async ({ page }) => {
    await page.goto('/overview');
    await page.waitForURL('**/auth/login');
    await expect(page.getByRole('heading', { name: 'Sign in to Kosh' })).toBeVisible();
  });

  test('the sign-in page offers Google', async ({ page }) => {
    await page.goto('/auth/login');
    const google = page.getByRole('button', { name: 'Continue with Google' });
    await expect(google).toBeVisible();
    await expect(google).toBeEnabled();
  });

  test('a failed Google sign-in says so in plain words', async ({ page }) => {
    await page.goto('/auth/login?error=oauth_failed');
    await expect(page.getByRole('alert')).toContainText("Google couldn't sign you in. Try again.");
  });

  test('signing in lands on the overview', async ({ page }) => {
    await page.goto('/auth/login');
    // Shows "Continue with Google" but uses a password login in test mode.
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.waitForURL(/\/overview/);
    await expect(page.getByRole('button', { name: /your menu/i })).toBeVisible();
  });

  test('the sign-in page offers email and password', async ({ page }) => {
    await page.goto('/auth/login');
    await expect(page.getByLabel(/^Email/)).toBeVisible();
    await expect(page.getByLabel(/^Password/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('a new login made with email and password signs in', async ({ page, browser }) => {
    const email = `pw-${Date.now()}@example.com`;
    const password = 'a-long-enough-password';

    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Create a login' }).click();
    await page.getByLabel(/^Your name/).fill('Meera Iyer');
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Create login' }).click();
    await page.waitForURL(/\/overview/);

    // A fresh browser signs in with the same email and password.
    const fresh = await browser.newContext();
    const again = await fresh.newPage();
    await again.goto('/auth/login');
    await again.getByLabel(/^Email/).fill(email);
    await again.getByLabel(/^Password/).fill('not-the-password');
    await again.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(again.getByRole('alert')).toContainText("That email and password don't match.");
    await again.getByLabel(/^Password/).fill(password);
    await again.getByRole('button', { name: 'Sign in', exact: true }).click();
    await again.waitForURL(/\/overview/);
    await fresh.close();
  });

  test('forgot password answers the same whatever the address', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel(/^Email/).fill('nobody-here@example.com');
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'If nobody-here@example.com has a Kosh login' })).toBeVisible();
  });

  test('a broken reset link says so', async ({ page }) => {
    await page.goto('/auth/reset-password?error=INVALID_TOKEN');
    await expect(page.getByRole('alert')).toContainText('This link has expired or was already used.');
  });
});

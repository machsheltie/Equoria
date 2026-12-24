/**
 * Celestial Night Navigation — E2E Tests
 *
 * Tests the Celestial Night UI shell, navigation structure, and World Hub:
 *  - Home page loads with the stable's heading
 *  - Navigation menu (via hamburger) shows all main sections
 *  - World Hub loads with location cards
 *  - Location card navigation works
 *  - Protected routes redirect unauthenticated users to /login
 */
import { test, expect } from '@playwright/test';
import { openHomeRooms, openNavPanel, openRealm } from './helpers/nav';

// ─────────────────────────────────────────────────────────────────────────────
// Authenticated Navigation Tests (uses storageState from global setup)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Celestial Night Navigation — Authenticated', () => {
  test('home page is the stable', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Old contract: h1 "My Stable". Q-DESK-1108 A: Home is the stable page.
    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });
    await expect(page.getByRole('tab', { name: 'Mares' })).toBeVisible();
  });

  test('navigation menu shows core sections via hamburger', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Wait for page to load
    await expect(page.locator('h1')).toBeVisible({ timeout: 15000 });

    // Equoria-rouwz (codex2.png / BF-02-FINAL): persistent 5-realm bottom ribbon
    // on desktop; mobile hamburger opens the full NavPanel.
    const navContainer = await openNavPanel(page);

    const homeMenu = await openHomeRooms(navContainer);
    // Old contract: Home and Stable, two links. They are one page now, listed as Stable
    // (Q-DESK-1108 A).
    await expect(homeMenu.getByRole('link', { name: 'Home', exact: true })).toHaveCount(0);
    for (const room of ['Stable', 'Staff', 'Inventory', 'Bank', 'Settings', 'Profile']) {
      await expect(homeMenu.getByRole('link', { name: room, exact: true }).first()).toBeVisible({
        timeout: 10000,
      });
    }

    // q249: Riders is listed under Marketplace (all for hire).
    const marketMenu = await openRealm(navContainer, 'marketplace');
    await expect(marketMenu.getByRole('link', { name: 'Riders', exact: true })).toBeVisible();
  });

  test('World Hub loads with location cards', async ({ page }) => {
    await page.goto('/world', { waitUntil: 'domcontentloaded' });

    // World Hub has data-testid="world-hub-page"
    await expect(page.locator('[data-testid="world-hub-page"]')).toBeVisible({
      timeout: 15000,
    });

    // Page heading
    await expect(page.locator('h1')).toContainText('The World', { timeout: 10000 });

    // Should show multiple Equoria Town location cards (at least 5 of the 7 locations)
    const locationLinks = page.locator('[data-testid="world-hub-page"] a');
    const count = await locationLinks.count();
    expect(count).toBeGreaterThanOrEqual(5);
  });

  test('clicking a World Hub location card navigates to sub-page', async ({ page }) => {
    await page.goto('/world', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('[data-testid="world-hub-page"]')).toBeVisible({
      timeout: 15000,
    });

    // Click the "Vet Clinic" location link — the first location card
    const vetLink = page.getByRole('link', { name: /Vet Clinic/i }).first();
    if (await vetLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      await vetLink.click();
      await expect(page).toHaveURL(/\/vet/, { timeout: 10000 });
    } else {
      // If specific link not found, click first location link
      const firstLink = page.locator('[data-testid="world-hub-page"] a').first();
      await firstLink.click();
      // Should navigate away from /world
      await page.waitForURL((url) => !url.pathname.endsWith('/world'), { timeout: 10000 });
      expect(page.url()).not.toMatch(/\/world$/);
    }
  });

  test('home page shows the horses of the player', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });

    // global-setup's player has a horse. Old contract: a card, or a getting-started line.
    await expect(page.getByTestId('horse-card').first()).toBeVisible({ timeout: 15000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Unauthenticated — Protected Route Redirect
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Celestial Night Navigation — Unauthenticated', () => {
  // Fresh session with no auth cookies
  test.use({ storageState: { cookies: [], origins: [] } });

  test('protected route /stable redirects to /login', async ({ page }) => {
    await page.goto('/stable', { waitUntil: 'domcontentloaded' });

    // ProtectedRoute redirects unauthenticated users to /login
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  });

  test('protected route /world redirects to /login', async ({ page }) => {
    await page.goto('/world', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  });

  test('protected route /training redirects to /login', async ({ page }) => {
    await page.goto('/training', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  });
});

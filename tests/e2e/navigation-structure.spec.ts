/**
 * Navigation Structure — 5-Realm Persistent Shell E2E (Equoria-rouwz / codex2.png, BF-02)
 *
 * Verifies:
 *  - Desktop (1440px): legacy SidebarNav is gone, hamburger is hidden, the 5-realm
 *    persistent bottom ribbon renders with HOME/WORLD/COMMUNITY/MARKETPLACE/COMPETE,
 *    Messages sits in the top HUD bar, and clicking WORLD opens the attached painted
 *    WORLD location gallery directly above the ribbon.
 *  - Mobile (375×812): hamburger opens NavPanel, BottomNav renders with 5 realms
 *    and a gold-dot active indicator on the current route, clicking a realm opens
 *    its attached submenu, and Escape closes dialogs cleanly.
 *
 * Uses the authenticated storageState from global setup.
 */
import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Desktop — Persistent 5-Realm Bottom Ribbon + Attached WORLD Submenu
// ─────────────────────────────────────────────────────────────────────────
test.describe('Persistent 5-Realm Shell — desktop (1440px)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('22-8-E2E-001: 5-realm bottom ribbon replaces desktop sidebar', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const bottomNav = page.getByTestId('bottom-nav');
    await expect(bottomNav).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('sidebar-nav')).toHaveCount(0);

    for (const realm of ['home', 'world', 'community', 'marketplace', 'compete']) {
      await expect(page.getByTestId(`bottom-nav-${realm}`)).toBeVisible();
    }
    await expect(page.getByTestId('bottom-nav-active-dot-home')).toBeVisible({ timeout: 5000 });
  });

  test('22-8-E2E-002: clicking WORLD opens the attached painted WORLD submenu and Escape closes it', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const world = page.getByTestId('bottom-nav-world');
    await expect(world).toBeVisible({ timeout: 15000 });
    await world.click();

    const submenu = page.getByTestId('realm-submenu-world');
    await expect(submenu).toBeVisible();
    await expect(submenu.getByTestId('world-submenu-gallery')).toBeVisible();
    await expect(submenu.getByRole('link', { name: 'Equoria Town', exact: true })).toBeVisible();
    await expect(submenu.getByRole('link', { name: 'Vet Clinic', exact: true })).toBeVisible();
    await expect(
      submenu.getByRole('link', { name: 'Breeding Specialist', exact: true })
    ).toBeVisible();
    await expect(
      submenu.getByRole('link', { name: 'Bridleway Clothiers', exact: true })
    ).toBeVisible();
    await expect(submenu.getByRole('link', { name: 'Breeding Specialist', exact: true })).toBeVisible();
    await expect(submenu.getByRole('link', { name: 'Bridleway Clothiers', exact: true })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(submenu).not.toBeVisible();
  });

  test('22-8-E2E-003: hamburger is hidden on desktop and Messages sits in the top HUD bar', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('bottom-nav')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('hamburger-menu')).toHaveCount(0);
    await expect(page.getByTestId('top-hud-messages')).toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Mobile — BottomNav + Attached Submenu + Hamburger NavPanel
// ─────────────────────────────────────────────────────────────────────────
test.describe('MobileNav — phone (375×812)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('22-8-E2E-005: bottom nav renders with 5 items at 375px', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const bottomNav = page.getByTestId('bottom-nav');
    await expect(bottomNav).toBeVisible({ timeout: 15000 });

    for (const realm of ['home', 'world', 'community', 'marketplace', 'compete']) {
      await expect(page.getByTestId(`bottom-nav-${realm}`)).toBeVisible();
    }
  });

  test('22-8-E2E-006: active tab shows gold-dot indicator on home route', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.getByTestId('bottom-nav')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('bottom-nav-active-dot-home')).toBeVisible({ timeout: 5000 });
  });

  test('22-8-E2E-007: hamburger opens NavPanel overlay', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const hamburger = page.getByTestId('hamburger-menu');
    await expect(hamburger).toBeVisible({ timeout: 15000 });
    await hamburger.click();
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).not.toBeVisible();
  });

  test('22-8-E2E-008: a bottom-bar realm opens its attached submenu', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const world = page.getByTestId('bottom-nav-world');
    await expect(world).toBeVisible({ timeout: 15000 });
    await world.click();
    const list = page.getByRole('dialog', { name: 'World' });
    await expect(list).toBeVisible();
    await expect(list.getByRole('link', { name: 'Vet Clinic', exact: true })).toBeVisible();
  });
});

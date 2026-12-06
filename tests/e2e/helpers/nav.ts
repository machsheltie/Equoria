import { expect, type Locator, type Page } from '@playwright/test';

// Equoria-rouwz (owner ruling BF-02-FINAL, codex2.png):
// The legacy desktop SidebarNav is replaced by the persistent 5-realm bottom
// ribbon (`bottom-nav`) + directly attached `RealmSubmenu` dialogs across both
// desktop and mobile. On mobile (<1024px) the top-bar hamburger also opens the
// full `NavPanel` overlay dialog.
//
// `openNavPanel(page)` returns a Locator scoped to the active navigation shell:
//   - Desktop (>=1024px): the always-visible persistent 5-realm `bottom-nav`
//   - Mobile (<1024px): clicks `hamburger-menu` and returns the full `NavPanel`
export async function openNavPanel(page: Page): Promise<Locator> {
  const viewport = page.viewportSize();
  const isDesktop = viewport ? viewport.width >= 1024 : true;

  if (isDesktop) {
    const ribbon = page.getByTestId('bottom-nav');
    await expect(ribbon).toBeVisible({ timeout: 15_000 });
    return ribbon;
  }

  const hamburger = page.getByTestId('hamburger-menu');
  await expect(hamburger).toBeVisible({ timeout: 15_000 });
  await hamburger.click();
  const panel = page.getByRole('dialog', { name: 'Navigation menu' });
  await expect(panel).toBeVisible({ timeout: 5_000 });
  return panel;
}

/** Open the Home realm's attached submenu on desktop, or return the already-open mobile NavPanel. */
export async function openHomeRooms(nav: Locator): Promise<Locator> {
  return openRealm(nav, 'home');
}

/**
 * Open a realm's submenu dialog when using the persistent 5-realm bottom ribbon.
 * When `nav` is already the mobile full `NavPanel` dialog, returns `nav` unchanged.
 */
export async function openRealm(nav: Locator, realm: string): Promise<Locator> {
  const page = nav.page();
  const button = nav.getByTestId(`bottom-nav-${realm}`);
  if ((await button.count()) === 0) return nav;
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    const anyOpenSubmenu = page.locator('[data-testid^="realm-submenu-"]');
    if ((await anyOpenSubmenu.count()) > 0) {
      await page.keyboard.press('Escape');
      await expect(anyOpenSubmenu).toHaveCount(0);
    }
    await button.click();
  }
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const dialog = page.getByTestId(`realm-submenu-${realm}`);
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  return dialog;
}

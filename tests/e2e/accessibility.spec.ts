/**
 * Automated Accessibility Suite — Equoria-yhg0g (UX spec 13.4 Testing Strategy)
 *
 * Runs @axe-core/playwright against the highest-value beta surfaces using
 * REAL login + REAL backend. There are NO bypass headers, NO test-user
 * impersonation headers, NO route interception — this conforms to the
 * CLAUDE.md testing philosophy and the 21R beta-readiness doctrine
 * (no test.skip on beta surfaces).
 *
 * Auth model
 * ----------
 * tests/e2e/global-setup.ts registers a real user through the real UI and
 * persists genuine auth cookies to storageState.json (the Playwright project
 * default `use.storageState`). The authenticated surfaces below therefore
 * exercise the production auth path with real session cookies.
 *
 * Unauthenticated surfaces (/login, /register) explicitly clear storageState
 * so axe runs against the real public pages.
 *
 * Threshold (documented per OPTIMAL_FIX_DISCIPLINE.md §6)
 * ------------------------------------------------------
 * The suite FAILS on axe `critical` and `serious` impact violations only.
 * `moderate` and `minor` violations are REPORTED (attached + logged) but do
 * NOT fail the build *for now*. Rationale: this is a brand-new gate over an
 * existing codebase. Starting at critical+serious makes the gate immediately
 * adoptable and meaningful (it catches the WCAG-impactful regressions —
 * missing labels, contrast failures, broken ARIA, focus traps) without
 * drowning the signal in dozens of pre-existing minor/moderate findings that
 * would force a "make it green" weakening. The moderate/minor findings are
 * still surfaced on every run so the a11y debt is visible and tightenable
 * later (raise the threshold once the moderate backlog is filed + burned
 * down). This is a deliberate, documented posture decision — NOT a skip and
 * NOT a silenced assertion: a regression that introduces a critical/serious
 * violation on any covered page genuinely fails this suite.
 *
 * CI wiring
 * ---------
 * This file is registered under its own Playwright project, `a11y`
 * (see playwright.config.ts). It runs on a single browser (chromium) and
 * can be invoked independently:  `npx playwright test --project=a11y`.
 * It is a real, runnable suite — not skipped.
 */

import { test, expect, type Page } from '@playwright/test';
import {
  assertNoCriticalA11yViolations,
  keyboardSweep,
  sampledContrast,
} from './helpers/accessibility';
import { readTestCredentials } from './helpers/credentials';

async function loginWithRealCredentials(page: Page) {
  const { email, password } = readTestCredentials();
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h2')).toContainText('Welcome Back', { timeout: 15000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL('/', { timeout: 20000 });
}

// ─────────────────────────────────────────────────────────────────────────────
// Unauthenticated surfaces — clear storageState so axe sees the real public UI
// ─────────────────────────────────────────────────────────────────────────────
test.describe('a11y — public surfaces (real backend, no auth)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('login page has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2')).toContainText('Welcome Back', { timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'login');
  });

  test('register page has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/register', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2')).toContainText('Join the Realm', { timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'register');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Authenticated surfaces — real login each test (fresh session; the suite may
// take long enough that the 15-min storageState cookie expires).
// ─────────────────────────────────────────────────────────────────────────────
test.describe('a11y — authenticated beta surfaces (real login, real DB)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Home hub (/) has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await loginWithRealCredentials(page);
    // The stable page; global-setup gave the player a horse.
    await expect(page.getByTestId('horse-card').first()).toBeVisible({ timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'home-hub');
  });

  test('World Hub (/world) has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await loginWithRealCredentials(page);
    await page.goto('/world', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('world-hub-page')).toBeVisible({ timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'world-hub');
  });

  test('Horse detail (/horses/:id) has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await loginWithRealCredentials(page);
    await page.goto('/stable', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });
    const firstCard = page.locator('[data-testid="horse-card"]').first();
    await firstCard.waitFor({ state: 'visible', timeout: 15000 });
    await firstCard.click();
    await expect(page).toHaveURL(/\/horses\/\d+/, { timeout: 10000 });
    await expect(page.getByTestId('horse-detail-overview')).toBeVisible({ timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'horse-detail');
  });

  test('Training page (/training) has no critical/serious axe violations', async ({ page }) => {
    test.setTimeout(60000);
    await loginWithRealCredentials(page);
    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('training-page')).toBeVisible({ timeout: 15000 });
    await assertNoCriticalA11yViolations(page, 'training');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Story 30.5 key pages (Equoria-oey96.10): the eight highest-traffic pages —
// login, hub, train, compete, horse detail, breed, results, messages — and the
// Hall of Fame (Equoria-r7nhc.5), scanned as rendered, then again under forced-colors emulation with a keyboard-only
// Tab sweep. "Breed" is the horse page's Stud / Sale tab: the Breeding Hall
// route was removed (owner ruling q89) and /breeding now redirects to /stable.
// ─────────────────────────────────────────────────────────────────────────────

type KeyPage = {
  name: string;
  auth: boolean;
  open: (page: Page) => Promise<void>;
};

function starterHorseId(): number {
  const { testHorseId } = readTestCredentials();
  if (!testHorseId) {
    throw new Error('E2E_TEST_HORSE_ID missing: global-setup did not record the starter horse.');
  }
  return testHorseId;
}

/** Wait until no loading spinner, skeleton or busy region is left on the page. */
async function waitForSettledContent(page: Page) {
  await expect(
    page.locator('[data-testid="loading-spinner"], [data-testid$="-skeleton"], [aria-busy="true"]')
  ).toHaveCount(0, { timeout: 20000 });
}

const keyPages: KeyPage[] = [
  {
    name: 'login',
    auth: false,
    open: async (page) => {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h2')).toContainText('Welcome Back', { timeout: 15000 });
    },
  },
  {
    name: 'home-hub',
    auth: true,
    open: async (page) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 15000 });
    },
  },
  {
    name: 'training',
    auth: true,
    open: async (page) => {
      await page.goto('/training', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('training-page')).toBeVisible({ timeout: 15000 });
    },
  },
  {
    name: 'competitions',
    auth: true,
    open: async (page) => {
      await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('competition-browser-page')).toBeVisible({ timeout: 20000 });
      await expect(page.locator('h1')).toContainText('Competition Arena', { timeout: 10000 });
    },
  },
  {
    name: 'horse-detail',
    auth: true,
    open: async (page) => {
      await page.goto(`/horses/${starterHorseId()}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('horse-detail-overview')).toBeVisible({ timeout: 15000 });
    },
  },
  {
    name: 'breeding-stud-sale',
    auth: true,
    open: async (page) => {
      await page.goto(`/horses/${starterHorseId()}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('horse-detail-overview')).toBeVisible({ timeout: 15000 });
      await page.getByRole('tab', { name: /Stud \/ Sale/ }).click();
      await expect(page.getByTestId('stud-sale-tab')).toBeVisible({ timeout: 15000 });
    },
  },
  {
    name: 'competition-results',
    auth: true,
    open: async (page) => {
      await page.goto('/competition-results', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('competition-results-page')).toBeVisible({ timeout: 20000 });
    },
  },
  {
    name: 'messages',
    auth: true,
    open: async (page) => {
      await page.goto('/messages', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1')).toContainText('Messages', { timeout: 15000 });
    },
  },
  {
    name: 'hall-of-fame',
    auth: true,
    open: async (page) => {
      await page.goto('/hall-of-fame', { waitUntil: 'domcontentloaded' });
      // The board comes only once the Hall has been read.
      await expect(page.getByRole('heading', { name: 'Nominees' })).toBeVisible({ timeout: 15000 });
    },
  },
];

test.describe('a11y — Story 30.5 key pages (real login, real DB)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  // competitions: the selected filter chips measured #dcebff on #3a6fdd, 3.86:1
  // at 12px (WCAG 1.4.3 needs 4.5:1). Fixed by --celestial-primary-fill #3163cc,
  // 4.59:1 (Equoria-oey96.74, owner ruling q344).
  for (const keyPage of keyPages.filter((p) =>
    [
      'competitions',
      'breeding-stud-sale',
      'competition-results',
      'messages',
      'hall-of-fame',
    ].includes(p.name)
  )) {
    test(`${keyPage.name} has no critical/serious axe violations`, async ({ page }) => {
      test.setTimeout(60000);
      await loginWithRealCredentials(page);
      await keyPage.open(page);
      await waitForSettledContent(page);
      await assertNoCriticalA11yViolations(page, keyPage.name);
    });
  }
});

test.describe('a11y — Story 30.5 key pages under forced colors (real login, real DB)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const keyPage of keyPages) {
    test(`${keyPage.name} has no critical/serious axe violations in forced-colors mode`, async ({
      page,
    }) => {
      test.setTimeout(90000);
      if (keyPage.auth) await loginWithRealCredentials(page);
      await keyPage.open(page);
      await waitForSettledContent(page);
      await sampledContrast(page, keyPage.name);
      await keyboardSweep(page, `${keyPage.name}-default`);

      await page.emulateMedia({ forcedColors: 'active' });
      await keyPage.open(page);
      await waitForSettledContent(page);
      expect(
        await page.evaluate(() => window.matchMedia('(forced-colors: active)').matches),
        'forced-colors emulation must be in effect before measuring'
      ).toBe(true);
      await test.info().attach(`forced-colors-${keyPage.name}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      await keyboardSweep(page, `${keyPage.name}-forced-colors`);
      // color-contrast is not scored here: axe reads the authored text color
      // but the forced background, so it reports pairs nobody sees. Measured
      // 2026-11-03 (Equoria-oey96.10): it scored the sidebar wordmark gold
      // #c8a84e on #ffffff (2.29:1) while the screenshot shows it painted in
      // the system text color. Contrast is asserted on the authored palette in
      // the default-mode tests; every other axe rule still runs here.
      await assertNoCriticalA11yViolations(page, `${keyPage.name}-forced-colors`, {
        disableRules: ['color-contrast'],
      });
    });
  }
});

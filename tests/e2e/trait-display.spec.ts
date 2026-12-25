/**
 * Trait Display E2E — Genetics tab (Equoria-2xa8l)
 *
 * Covers AC4 of the trait-display parity work (hriey / vpgmc / 4o9u4) against
 * the REAL backend + REAL DB, through the live HorseDetailPage → Genetics tab:
 *
 *   1. Open the Genetics tab on a real, owned horse (no bypass headers, real
 *      authenticated session from global-setup storageState).
 *   2. The Trait Discovery section renders the real trait counts, with no
 *      player "Discover Traits" control (Equoria-gu8jk).
 *   3. An owned fixture horse with a revealed trait opens the live trait-detail
 *      modal with an authored description. The close button dismisses it.
 *   4. axe accessibility: the rendered Genetics tab has zero critical/serious
 *      WCAG 2.1 A/AA violations.
 *
 * Per CLAUDE.md: real credentials, real backend, real DB. NO x-test-* bypass
 * headers, NO route interception, NO test.skip on the beta-critical path.
 */

import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { createAuthedSession } from './helpers/api';
import { readTestCredentials } from './helpers/credentials';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const failImpacts = new Set(['critical', 'serious']);

interface AxeViolationNode {
  target: string[];
}
interface AxeViolation {
  id: string;
  impact?: string;
  help: string;
  helpUrl: string;
  nodes: AxeViolationNode[];
}

/** Open the Genetics tab on the real seeded horse's detail page. */
async function openGeneticsTab(page: Page, horseId: number) {
  await page.goto(`/horses/${horseId}`, { waitUntil: 'domcontentloaded' });

  // Detail header settles first (h1 = horse name).
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 15000 });

  // The Genetics tab is a real role=tab button (HorseDetailPage). The label
  // text is "Genetics" (plus a leading icon).
  const geneticsTab = page.getByRole('tab', { name: /Genetics/ }).first();
  await expect(geneticsTab).toBeVisible({ timeout: 10000 });
  await geneticsTab.click();

  // The lazy Genetics tab renders Trait Discovery once the traits load.
  await expect(page.getByTestId('hidden-traits-section')).toBeVisible({ timeout: 20000 });
}

/** Run axe on the current page and fail on critical/serious WCAG violations. */
async function assertNoCriticalA11yViolations(page: Page, surfaceName: string) {
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  const violations = results.violations as AxeViolation[];

  await test.info().attach(`axe-${surfaceName}.json`, {
    body: JSON.stringify(violations, null, 2),
    contentType: 'application/json',
  });

  const blocking = violations.filter((v) => failImpacts.has((v.impact ?? '') as string));
  const summary = blocking
    .map(
      (v) =>
        `\n  • [${v.impact}] ${v.id} — ${v.help}\n    ${v.helpUrl}\n` +
        v.nodes
          .slice(0, 5)
          .map((n) => `    target: ${n.target.join(' ')}`)
          .join('\n')
    )
    .join('');

  expect(
    blocking,
    `[${surfaceName}] axe found ${blocking.length} critical/serious violation(s):${summary}`
  ).toEqual([]);
}

test.describe('Trait Display — Genetics tab (Equoria-2xa8l)', () => {
  test('renders the Genetics tab trait surface with no critical a11y violations', async ({
    page,
  }) => {
    const { testHorseId } = readTestCredentials();
    if (!testHorseId) {
      throw new Error(
        'E2E_TEST_HORSE_ID missing in process.env — global-setup must seed a starter horse'
      );
    }

    await openGeneticsTab(page, testHorseId);

    // Core beta-critical assertion: the Trait Discovery section renders from
    // the real discovery-status endpoint (unconditional whenever the horse is
    // a real owned horse).
    const discoverySection = page.locator('[data-testid="hidden-traits-section"]');
    await expect(discoverySection).toBeVisible({ timeout: 10000 });

    // axe runs on the live, data-populated Genetics tab.
    await assertNoCriticalA11yViolations(page, 'genetics-tab');
  });

  test('hidden-trait surface and discovery affordance render from real data', async ({ page }) => {
    const { testHorseId } = readTestCredentials();
    if (!testHorseId) {
      throw new Error('E2E_TEST_HORSE_ID missing in process.env');
    }

    // Owner rulings q174 / q213 (2026-10-28, Equoria-i366a, Equoria-nrto5):
    // Trait Discovery shows one chip per carried trait, read from the horse's
    // own trait list (GET /api/v1/traits/horse/:id): a dark blue "Hidden" chip
    // per hidden trait (count only, no name), a gold chip per revealed trait,
    // a greyed "Inactive" chip per dormant one. Old contract: the indicator
    // read GET /traits/discovery-status/:id and showed placeholders, a progress
    // bar and an "All Traits Discovered!" banner, all removed by that ruling.
    // The counts are read from the response the page itself makes.
    const traitsRes = page.waitForResponse(
      (resp) =>
        new URL(resp.url()).pathname === `/api/v1/traits/horse/${testHorseId}` &&
        resp.request().method() === 'GET' &&
        resp.status() === 200,
      { timeout: 30000 }
    );
    await openGeneticsTab(page, testHorseId);
    const traitsJson = (await (await traitsRes).json()) as {
      data?: {
        traits?: {
          positive?: unknown[];
          negative?: unknown[];
          dormant?: unknown[];
          hiddenCount?: number;
        };
      };
    };
    const buckets = traitsJson.data?.traits ?? {};
    const revealed = (buckets.positive?.length ?? 0) + (buckets.negative?.length ?? 0);
    const dormant = buckets.dormant?.length ?? 0;
    const hidden = buckets.hiddenCount ?? 0;

    const discoverySection = page.locator('[data-testid="hidden-traits-section"]');
    await expect(discoverySection).toBeVisible({ timeout: 10000 });

    // Equoria-gu8jk. OLD CONTRACT: when hidden traits existed, a "Discover
    // Traits" button had to be present. NEW RULING (owner, 2026-10-20): players
    // never reveal traits — grooms will — so there is no discover control in
    // any state.
    await expect(page.locator('[data-testid="discover-traits-button"]')).toHaveCount(0);
    await expect(discoverySection.getByText(/All Traits Discovered/i)).toHaveCount(0);

    // Exactly one chip per carried trait, in its real state. This player is not
    // the game owner, so a hidden trait is never named (Equoria-w4bvy).
    const noneYet = discoverySection.getByText('No traits discovered yet', { exact: true });
    if (revealed + dormant + hidden === 0) {
      await expect(noneYet).toBeVisible({ timeout: 8000 });
    } else {
      await expect(noneYet).toHaveCount(0);
      await expect(discoverySection.getByTestId('trait-chip-hidden')).toHaveCount(hidden);
      await expect(discoverySection.getByTestId('trait-card')).toHaveCount(revealed);
      await expect(discoverySection.getByTestId('trait-chip-inactive')).toHaveCount(dormant);
    }
    await expect(discoverySection.getByTestId('trait-chip-hidden-named')).toHaveCount(0);
  });

  test('TraitDetailModal opens from a discovered trait card and closes', async ({ browser }) => {
    const { testHorseId } = readTestCredentials();
    if (!testHorseId) {
      throw new Error('E2E_TEST_HORSE_ID missing in process.env');
    }

    const prisma = await loadE2ePrisma();
    const { breedId } = await prisma.horse.findUniqueOrThrow({ where: { id: testHorseId } });
    if (breedId == null) {
      throw new Error('The seeded starter horse must have a breed');
    }

    const session = await createAuthedSession(browser);
    let cleanupHorseId: number | undefined;
    try {
      // Open the fixture directly by ID, so the stable's cached list is irrelevant.
      const horse = await seedOwnedHorse(
        session,
        { breedId, name: `Trait Details ${Date.now()}`, sex: 'mare', age: 4 },
        {
          requireHorseListVisibility: false,
          onCreated: (horse) => {
            cleanupHorseId = horse.id;
          },
        }
      );
      await prisma.$transaction([
        prisma.horse.update({
          where: { id: horse.id },
          data: { epigeneticModifiers: { positive: ['adaptable'], negative: [], hidden: [] } },
        }),
      ]);

      const page = await session.context.newPage();
      await openGeneticsTab(page, horse.id);

      const card = page.getByTestId('trait-card').first();
      await expect(card).toBeVisible();
      await card.click();

      const modal = page.getByTestId('trait-detail-modal');
      await expect(modal).toBeVisible({ timeout: 5000 });
      const content = modal.getByTestId('trait-detail-content');
      await expect(content).toBeVisible();
      await expect(content).not.toContainText('No description available');

      await modal.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 5000 });
    } finally {
      try {
        await session.context.close();
      } finally {
        if (cleanupHorseId !== undefined) {
          await prisma.$transaction([prisma.horse.delete({ where: { id: cleanupHorseId } })]);
        }
      }
    }
  });
});

/**
 * Horse Detail — Progression Tab E2E (Equoria-prfgh, Equoria-c61qa child)
 *
 * Real-user coverage for the Progression tab on /horses/:id. The
 * TrainingRecommendations panel was removed by owner ruling 2026-10-07. Replaces the
 * deleted vi.mock'd unit tests:
 *
 *   - frontend/src/components/horse/__tests__/TrainingRecommendations.test.tsx
 *   - frontend/src/components/training/__tests__/TrainingHistoryPanel.test.tsx
 *
 * Constitution §3 mandate: vi.mock'd API/hook unit tests for these surfaces
 * are removed in favor of real-DB Playwright coverage. No bypass headers,
 * no mocks — uses the global-setup storage state + the seeded testHorseId.
 *
 * TrainingHistoryPanel lives inside TrainingDashboard (the /training page),
 * not inside ProgressionTab — its primary surface is already exercised by
 * tests/e2e/training-flow.spec.ts (training-page testid + train buttons).
 * This spec extends that coverage with a discipline-status assertion on the
 * /training page, so the deleted TrainingHistoryPanel unit test is replaced
 * by real-data E2E without inventing a second route for it.
 */

import { test, expect } from '@playwright/test';
import { readTestCredentials } from './helpers/credentials';

test.describe('Horse Detail — Progression Tab (Equoria-prfgh)', () => {
  // Owner ruling 2026-10-07 (Stacey) changed this test's contract. OLD: the
  // Progression tab renders a TrainingRecommendations panel. NEW: the game
  // never recommends what to train or enter, so neither that panel nor the
  // Age-Up Counter may render. The tab must still load for the owner.
  test('owner sees the Progression tab without recommendation or age-countdown panels', async ({
    page,
  }) => {
    const creds = readTestCredentials();
    const horseId = creds.testHorseId;
    if (!horseId) {
      throw new Error(
        'E2E_TEST_HORSE_ID missing in process.env — global-setup must seed a starter horse'
      );
    }

    await page.goto(`/horses/${horseId}`, { waitUntil: 'domcontentloaded' });

    // Header (h1) reflects the horse name — confirms the detail page loaded.
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 15000 });

    // Progression tab was added in Equoria-kdduk.
    // Equoria-c2erw: this used to be getByRole('button'). The horse-detail
    // tab strip migrated to CanonicalTabs (Radix Tabs) in Equoria-o5hub.11,
    // docs/design-system/DECISIONS.md section 6 — HorseDetailPage.tsx now renders
    // <TabsList>/<TabsTrigger>, so every trigger carries role="tab", not
    // role="button". The tab itself, its label and the click-through
    // assertions below are unchanged; only the ARIA role in the locator moves
    // to the one the ruled component actually exposes.
    const progressionTab = page.getByRole('tab', { name: /^Progression$/ }).first();
    await expect(progressionTab).toBeVisible({ timeout: 10000 });
    await progressionTab.click();

    // ProgressionTab container — lazy content may take a moment.
    await expect(page.locator('[data-testid="progression-tab"]')).toBeVisible({ timeout: 15000 });

    // The Discipline Scores section proves the tab rendered its real content
    // before the absence checks below run. Owner request 2026-10-28
    // (Equoria-a0fim) and ruling q217: the tab is the Points bar and the
    // Discipline Scores. Old contract: a score-progression section, removed
    // with the Horse Points history chart and Training History.
    await expect(
      page.locator('[data-testid="discipline-scores"] [data-testid^="discipline-score-"]').first()
    ).toBeVisible({
      timeout: 15000,
    });

    await expect(page.getByRole('heading', { name: /Training Recommendations/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Age-Up Counter/i })).toHaveCount(0);
  });

  test('training dashboard exposes discipline status surface (DisciplineStatusPanel)', async ({
    page,
  }) => {
    // DisciplineStatusPanel renders inside TrainingDashboard on /training
    // (Equoria-0fzdj.3 retired the player-facing Training History section).
    const creds = readTestCredentials();
    const horseId = creds.testHorseId;
    expect(horseId, 'global-setup must seed testHorseId').toBeTruthy();
    await page.goto(`/training?horse=${horseId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="training-page"]')).toBeVisible({ timeout: 20000 });

    // The "Discipline Status" heading renders unconditionally once a horse is
    // selected via ?horse=<id>; "Training History" must not appear.
    await expect(page.getByRole('heading', { name: /Discipline Status/i }).first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByRole('heading', { name: /Training History/i })).toHaveCount(0);
  });
});

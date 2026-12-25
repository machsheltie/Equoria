/**
 * Training Flow — E2E Tests (Equoria-aqa6c, Equoria-c61qa child)
 *
 * Extends the canonical training coverage in core-game-flows.spec.ts (AC4) with
 * deeper assertions for the training modal sub-UI that vi.mock'd unit tests
 * previously covered:
 *
 *  - TrainingSessionModal trait-modifiers section renders against real horse data
 *  - Discipline selector is interactive and exposes a Check Eligibility action
 *  - TrainingDashboard exposes the "training-page" surface with at least one
 *    actionable train button (replaces TrainingDashboard.test.tsx grouping/filter
 *    unit tests with a real-data E2E that is honest about what users see)
 *
 * Constitution §3 mandate: vi.mock'd API-client/hook unit tests for these
 * surfaces have been removed in favor of this real-DB Playwright coverage.
 * Replaced files:
 *   - frontend/src/components/training/__tests__/TrainingDashboard.test.tsx
 *   - frontend/src/components/training/__tests__/TrainingSessionModal.test.tsx
 *   - frontend/src/components/training/__tests__/TrainingSessionModal.beta.test.tsx
 *
 * The horse history panel and recommendation panel sub-components are still
 * covered by their existing vi.mock tests; replacing them is tracked as a
 * separate follow-up (see Equoria-aqa6c notes).
 */
import { test, expect } from '@playwright/test';
import { createAuthedSession, type AuthedSession } from './helpers/api';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { makeHorseReadyToTrain, removeFixtureTrainer } from './fixtures/trainingReadiness';
import { trainAndAssertInPlace } from './helpers/training';

test.describe('Training Flow — Deep Modal & Dashboard Coverage', () => {
  let trainingHorseId: number | null = null;
  let fixtureTrainerId: number | null = null;
  let session: AuthedSession;

  test.beforeAll(async ({ browser }) => {
    // Authenticated request context inheriting global-setup storageState.
    session = await createAuthedSession(browser);

    // Resolve a valid breedId — IDs are auto-incremented, do not assume 1.
    let breedId = 1;
    const breedsRes = await session.request.get('/api/v1/breeds');
    if (breedsRes.ok()) {
      const breedsJson = await breedsRes.json();
      const breeds = breedsJson?.data ?? breedsJson ?? [];
      if (Array.isArray(breeds) && breeds.length > 0) {
        breedId = breeds[0].id;
      }
    }

    // Fresh horse — avoids cooldown contamination from prior runs.
    // Equoria-6p398.2 (audit Finding 2): POST /api/v1/horses handed any player
    // a free horse and is now closed (403). Seed the fixture from this process
    // through the real createHorse model function instead — no player-facing
    // creation route, no bypass header, no route interception.
    const horse = await seedOwnedHorse(
      session,
      {
        breedId,
        name: `Training Flow Horse ${Date.now()}`,
        sex: 'stallion',
        age: 5,
      },
      // Every assertion runs against the Training Grounds dashboard, which
      // reads the UNCACHED GET /training/trainable/:userId. This spec never
      // renders the cached horse list.
      { requireHorseListVisibility: false }
    );
    trainingHorseId = horse.id;

    // Behaviour change 2026-10-23: a never-fed horse counts as critical health
    // and cannot train ("Feed and vet to restore health"). Old contract: a
    // freshly seeded horse could train at once. New: it has to have been fed,
    // so it is given a feeding two days ago (fixtures/feedHistory.ts).
    await markHorseFedTwoDaysAgo(horse.id);
    // Owner rulings 2026-10-23 and 2026-10-26: a horse never vetted is in Bad
    // health, and a trainer is required to train. A seeded horse has neither,
    // so it was listed "Not Fit to Train" with no Train button; it is given a
    // vet visit and a fixture trainer (fixtures/trainingReadiness.ts).
    fixtureTrainerId = await makeHorseReadyToTrain(horse.id);
  });

  test.afterAll(async () => {
    if (fixtureTrainerId !== null) {
      await removeFixtureTrainer(fixtureTrainerId);
    }
    await session?.context.close();
  });

  test('training dashboard exposes the training-page surface with action buttons', async ({
    page,
  }) => {
    expect(trainingHorseId).not.toBeNull();

    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="training-page"]')).toBeVisible({
      timeout: 20000,
    });

    // The fresh horse must be actionable (no cooldown). This replaces the
    // unit-test assertion that ready horses render with a Train action.
    const trainBtn = page.locator(`[data-testid="train-button-${trainingHorseId}"]`);
    await expect(trainBtn).toBeVisible({ timeout: 15000 });
  });

  // Owner ruling 2026-10-23 (Equoria-576c0.1; ruling Q9 2026-10-21): a weekly
  // session adds a flat +5 with no trait scaling, and the training screens'
  // invented Trait Modifiers panel is removed. OLD CONTRACT: this test required
  // that panel to render. NEW: the session popup opens against the real horse
  // and shows no trait modifiers.
  test('opening the training modal shows no trait modifiers section', async ({ page }) => {
    expect(trainingHorseId).not.toBeNull();

    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="training-page"]', { timeout: 20000 });

    const trainBtn = page.locator(`[data-testid="train-button-${trainingHorseId}"]`);
    await expect(trainBtn).toBeVisible({ timeout: 15000 });
    await trainBtn.click();

    // The popup has really opened (its real action is there) before the
    // absence checks run.
    // Old contract: 'Start Training', because the fixture trainer was invisible to the page
    // (Equoria-6ylxn.3).
    await expect(page.getByRole('button', { name: /train horse\s*\d/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.locator('[data-testid="trait-modifiers-section"]')).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText(/trait modifiers/i)).toHaveCount(0);
  });

  test('training modal exposes Train Horse with its fee and Check Eligibility actions', async ({
    page,
  }) => {
    expect(trainingHorseId).not.toBeNull();

    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="training-page"]', { timeout: 20000 });

    const trainBtn = page.locator(`[data-testid="train-button-${trainingHorseId}"]`);
    await expect(trainBtn).toBeVisible({ timeout: 15000 });
    await trainBtn.click();

    // Both real actions must be present and not replaced by a no-op placeholder.
    // This replaces the deleted .beta.test.tsx negative-assertion that the
    // "Learn more about traits" no-op button is absent.
    // Old contract: 'Start Training', because the fixture trainer was invisible to the page
    // (Equoria-6ylxn.3).
    await expect(page.getByRole('button', { name: /train horse\s*\d/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByRole('button', { name: /check eligibility/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByRole('button', { name: /learn more about traits/i })).toHaveCount(0);
  });

  // Owner ruling q173 (2026-10-28): no results popup; the popup closes and
  // the row moves (old contract: a "Training Results" view with the date).
  test('submitting training closes the popup and moves the horse, with a real next date (Equoria-8gwtm)', async ({
    page,
  }) => {
    expect(trainingHorseId).not.toBeNull();

    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="training-page"]', { timeout: 20000 });

    const trainBtn = page.locator(`[data-testid="train-button-${trainingHorseId}"]`);
    await expect(trainBtn).toBeVisible({ timeout: 15000 });
    await trainBtn.click();

    // Equoria-8gwtm: the other tests in this file stop at Start-Training
    // button VISIBILITY. Actually train, and assert a real next date.
    await trainAndAssertInPlace(page, trainingHorseId as number);
  });
});

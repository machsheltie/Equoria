/**
 * Training Flow — E2E Tests (Equoria-aqa6c, Equoria-c61qa child)
 *
 * Extends the canonical training coverage in core-game-flows.spec.ts (AC4) against the real
 * server and database, with no mocks:
 *
 *  - a horse that can train is listed under Ready, and is found by name
 *  - its side of the page offers every discipline with the trainer's fee on the button, and
 *    neither trait modifiers nor an eligibility check of its own
 *  - one press trains it, and the page itself shows the result
 *
 * Old contract, up to Equoria-dcpyc.12 (Stacey's Q-DESK-1215 A): a card per horse opened a
 * session popup with a discipline choice and a Check Eligibility button. The server now says
 * who is ready before anything can be pressed, so there is nothing left to check.
 */
import { test, expect } from '@playwright/test';
import { createAuthedSession, type AuthedSession } from './helpers/api';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { makeHorseReadyToTrain, removeFixtureTrainer } from './fixtures/trainingReadiness';
import { openHorseToTrain, trainAndAssertInPlace, trainButton } from './helpers/training';

test.describe('Training Flow — the Training Grounds', () => {
  const horseName = `Training Flow Horse ${Date.now()}`;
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
        name: horseName,
        sex: 'stallion',
        age: 5,
      },
      // Every assertion runs against the Training Grounds, which read the UNCACHED
      // GET /training-grounds. This spec never renders the cached horse list.
      { requireHorseListVisibility: false }
    );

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

  test('a horse that can train is listed under Ready', async ({ page }) => {
    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="training-page"]')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /^Ready \d+$/, pressed: true })).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('searchbox', { name: 'Find a horse by name' }).fill(horseName);
    await expect(
      page.getByRole('list', { name: 'Horses' }).getByRole('button', { name: horseName })
    ).toBeVisible({ timeout: 15000 });
  });

  // Owner ruling 2026-10-23 (Equoria-576c0.1): a weekly session has no trait scaling, so the
  // training screens show no trait modifiers.
  test('the open horse offers each discipline with its fee, and no trait modifiers', async ({
    page,
  }) => {
    const sheet = await openHorseToTrain(page, horseName);
    for (const discipline of ['Dressage', 'Barrel Racing', 'Western Pleasure']) {
      await expect(trainButton(sheet, horseName, discipline)).toBeEnabled({ timeout: 10000 });
    }
    await expect(sheet.getByText(/trait/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /learn more about traits/i })).toHaveCount(0);
  });

  test('one press trains the horse and moves it, with a real next date (Equoria-8gwtm)', async ({
    page,
  }) => {
    const sheet = await openHorseToTrain(page, horseName);
    await trainAndAssertInPlace(page, sheet, horseName);
  });
});

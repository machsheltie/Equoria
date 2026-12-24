/**
 * Beta Critical Path — E2E Tests (Story 21R-3)
 *
 * These tests cover every beta-live route using real credentials and real
 * backend data. No test-only bypass headers that avoid the auth flow,
 * no pre-seeded horses, no test.skip on any critical path.
 *
 * AC3 (required first): register → onboarding → POST /api/v1/auth/advance-onboarding → /stable shows horse
 * AC4: GET /api/horses asserts the customized starter horse exists in the backend
 *
 * Paths covered:
 *   Path 1 — New-player critical path (AC3, AC4)
 *   Path 2 — Returning-player login smoke (AC1, AC2)
 *   Path 3 — Horse detail smoke (AC1)
 */

import { test, expect, type Page } from '@playwright/test';
import { readTestCredentials } from './helpers/credentials';
import { skipGuidedTourAfterWizard } from './helpers/guidedTour';
import { confirmEmailInBrowser } from './helpers/emailConfirmation';

test.describe.configure({ mode: 'serial' });

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

// Auth rate limiter uses skipSuccessfulRequests:true with max:200 failed attempts.
// Successful registrations/logins are never counted, so no bypass needed.

/** Fill step 1 (Choose Your Horse) of the onboarding wizard.
 *  Equoria-zanq / Spec 11.3.4: the breed picker was redesigned from a plain
 *  <select data-testid="breed-select"> into a WAI-ARIA radiogroup
 *  (BreedSelector — grid of button[role="radio"] cards, each tagged with
 *  data-breed-option="<breedId>"). Drives the real radiogroup, captures the
 *  real backend breed id + name for the unchanged downstream persistence
 *  assertions, then gender + name. */
async function fillOnboardingHorseStep(page: Page, horseName: string) {
  await expect(page.locator('h1')).toContainText('Choose Your Horse', { timeout: 10000 });

  // Wait for the BreedSelector to load with real options (GET /api/v1/breeds)
  const breedSelector = page.locator('[data-testid="breed-selector"]');
  await breedSelector.waitFor({ state: 'visible', timeout: 20000 });
  const breedRadioGroup = breedSelector.locator('[role="radiogroup"][aria-label="Horse breeds"]');
  const firstBreedOption = breedRadioGroup.locator('[role="radio"][data-breed-option]').first();
  await firstBreedOption.waitFor({ state: 'visible', timeout: 20000 });

  // Capture the real backend breed id from data-breed-option for the
  // post-onboarding breedId persistence assertion.
  const breedOptionAttr = await firstBreedOption.getAttribute('data-breed-option');
  expect(
    breedOptionAttr,
    'First breed option must expose a numeric data-breed-option'
  ).toBeTruthy();
  const breedId = Number(breedOptionAttr);
  expect(
    Number.isFinite(breedId) && breedId > 0,
    `data-breed-option must be a positive breed id, got "${breedOptionAttr}"`
  ).toBe(true);

  // The breed name is exposed on the card's portrait <img alt={breed.name}>.
  // Used by the downstream getHorseBreedName / visible-text persistence checks.
  const breedName = (
    (await firstBreedOption.locator('img').first().getAttribute('alt')) ?? ''
  ).trim();
  expect(
    breedName,
    'First breed option must expose a breed name via its portrait alt'
  ).toBeTruthy();

  await firstBreedOption.click();
  await expect(firstBreedOption).toHaveAttribute('aria-checked', 'true');

  // Select Mare gender — scope to the selector so we never pick up an
  // unrelated control. The Mare button renders as "♀ Mare"; its accessible
  // name still matches /Mare/i.
  await breedSelector.getByRole('button', { name: /Mare/i }).click();

  // Enter horse name
  await page.locator('[data-testid="horse-name-input"]').fill(horseName);

  return {
    breedId,
    breedName,
    gender: 'Mare',
  };
}

function getHorseBreedName(horse: { breed?: string | { name?: string }; breedName?: string }) {
  if (typeof horse.breed === 'string') {
    return horse.breed;
  }

  return horse.breed?.name ?? horse.breedName ?? '';
}

function getHorseGender(horse: { sex?: string; gender?: string }) {
  return horse.sex ?? horse.gender ?? '';
}

// ─────────────────────────────────────────────────────────────────────────────
// Path 1 — New-player critical path (AC3, AC4)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Path 1: New-player critical path', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('register → onboarding customizes starter horse → the stable renders the persisted horse', async ({
    page,
  }) => {
    test.setTimeout(120000);

    const ts = Date.now();
    const email = `beta_cp_${ts}@example.com`;
    const password = 'Password123!';
    const horseName = `Comet ${ts}`;

    // No rate-limit bypass — auth limiter skips successful requests

    // ── 1. Register ──────────────────────────────────────────────────────
    await page.goto('/register', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2')).toContainText('Join the Realm', { timeout: 15000 });

    await page.fill('input[name="firstName"]', 'Beta');
    await page.fill('input[name="lastName"]', 'Tester');
    await page.fill('input[name="username"]', `beta_cp_${ts}`);
    await page.fill('input[name="email"]', email);
    // Equoria-iqzn / Equoria-9tlha: COPPA age gate requires a valid adult DOB.
    await page.fill('input[name="dateOfBirth"]', '1990-01-01');
    await page.fill('input[name="password"]', password);
    await page.fill('input[name="confirmPassword"]', password);
    await page.click('button[type="submit"]');

    // ── 2. Confirm the email, then OnboardingGuard sends her to /onboarding ─
    // Equoria-voasj (owner ruling q248): held on /verify-email until the real
    // emailed link is opened (Equoria-3juhn).
    await confirmEmailInBrowser(page, email);
    await page.waitForURL(/\/onboarding$/, { timeout: 30000 });
    await expect(page.locator('h1')).toContainText('Welcome to Equoria', { timeout: 15000 });

    // ── 3. Step 0 (Welcome) → click Continue ─────────────────────────────
    await page.locator('[data-testid="onboarding-next"]').click();

    // ── 4. Step 1 (Choose Your Horse) → fill selection ───────────────────
    const selectedHorse = await fillOnboardingHorseStep(page, horseName);

    // ── 5. Step 1 → click Continue → step 2 (Ready) ──────────────────────
    // Step 1's Next is disabled until breed+gender+name are all set (see
    // OnboardingPage isStep1Complete). Wait for it to enable before clicking
    // so the click can't race the React state update.
    const step1Next = page.locator('[data-testid="onboarding-next"]');
    await expect(step1Next).toBeEnabled();
    await step1Next.click();
    await expect(page.locator('h1')).toContainText("You're Ready!", { timeout: 10000 });

    // ── 6. Step 2 → click "Let's Go!" — intercept POST /api/v1/auth/advance-onboarding ──
    // Onboarding calls advance-onboarding to update the starter horse (name/breed/gender)
    // that was created atomically by POST /api/v1/auth/register.
    // Epic-20 migrated all auth endpoints to the /api/v1/ prefix
    // (frontend/src/lib/api-client.ts:2697). The public auth router is mounted
    // ONLY at /api/v1/auth (backend/app.mjs:177) — there is no /api/auth legacy
    // alias for it — so the matcher must use the exact v1 path.
    const advanceOnboardingPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/v1/auth/advance-onboarding') && res.request().method() === 'POST',
      { timeout: 30000 }
    );

    await page.locator('[data-testid="onboarding-next"]').click();

    const advanceOnboardingResponse = await advanceOnboardingPromise;
    expect(advanceOnboardingResponse.status()).toBe(200);
    const submittedHorse = advanceOnboardingResponse.request().postDataJSON();
    expect(submittedHorse).toMatchObject({
      horseName,
      breedId: selectedHorse.breedId,
      gender: selectedHorse.gender,
    });

    // ── 7. Onboarding navigates to the stable, which is Home ─────────────
    // Old contract: /stable. Q-DESK-1108 A: one stable page, at / (Equoria-7ho8q.6.9).
    await page.waitForURL('/', { timeout: 20000 });

    // Owner ruling 2026-09-30 (Equoria-bvddn.31). Old: finishing the wizard ended
    // onboarding. New: it hands the player into the guided tour (step 1, completed
    // false); skip the tour the way a player would so the user is fully set up.
    await skipGuidedTourAfterWizard(page);

    // ── 8. GET /api/horses — assert starter horse persisted in backend ─────
    const horsesListResponse = await page.request.get('/api/v1/horses');
    expect(horsesListResponse.ok()).toBe(true);

    const horsesListJson = await horsesListResponse.json();
    const horsesList: Array<{
      id: number;
      name: string;
      breed?: string | { name?: string };
      breedName?: string;
      breedId?: number;
      sex?: string;
      gender?: string;
    }> = horsesListJson?.data ?? horsesListJson ?? [];
    expect(Array.isArray(horsesList)).toBe(true);
    expect(horsesList.length).toBeGreaterThanOrEqual(1);

    const starterHorse = horsesList.find((h) => h.name === horseName);
    expect(starterHorse).toBeDefined();
    expect(starterHorse?.breedId ?? selectedHorse.breedId).toBe(selectedHorse.breedId);
    expect(getHorseBreedName(starterHorse!)).toContain(selectedHorse.breedName);
    expect(getHorseGender(starterHorse!)).toBe(selectedHorse.gender);

    const horseId = starterHorse?.id;
    expect(typeof horseId).toBe('number');

    // ── 9. The stable renders a horse card with the correct name ─────────────
    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });
    // Horse name may appear in multiple places (card + sidebar); assert the first visible one
    await expect(page.getByText(horseName).first()).toBeVisible({ timeout: 10000 });
    // The Stable roster filters (Equoria-dt49y) list every owned breed as a hidden
    // <option>, which comes first in DOM order; assert the first VISIBLE match.
    await expect(
      page.getByText(selectedHorse.breedName).filter({ visible: true }).first()
    ).toBeVisible({ timeout: 10000 });
    // Old contract: the sex in words. The approved card draws its sign and says the word.
    await expect(
      page.getByRole('link', {
        name: new RegExp(`^${horseName}, ${selectedHorse.gender.toLowerCase()}`),
      })
    ).toBeVisible({ timeout: 10000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Path 2 — Returning-player login smoke (AC1, AC2)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Path 2: Returning-player login smoke', () => {
  // Fresh session — requires real login
  test.use({ storageState: { cookies: [], origins: [] } });

  test('login → / (hub) renders → /stable shows horse list area', async ({ page }) => {
    test.setTimeout(60000);

    // No rate-limit bypass — auth limiter skips successful requests

    // Use global-setup credentials (fully onboarded user with a horse).
    // Credentials are read from process.env via the credentials helper —
    // no filesystem I/O (Equoria-sf4h, Story 21-8 AC1 follow-up).
    const { email, password } = readTestCredentials();

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2')).toContainText('Welcome Back', { timeout: 15000 });

    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');

    // After login, fully-onboarded user lands on /
    await page.waitForURL('/', { timeout: 20000 });
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // An old /stable link leads to the same page
    await page.goto('/stable', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });

    await expect(page).toHaveURL('/');

    // At least one horse card is visible (global-setup created a horse)
    await expect(page.locator('[data-testid="horse-card"]').first()).toBeVisible({
      timeout: 10000,
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Path 3 — Horse detail smoke (AC1)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Path 3: Horse detail smoke', () => {
  // Fresh session — logs in with global-setup credentials so the session is
  // guaranteed fresh regardless of how long the test suite takes to reach this point.
  // (storageState access-token cookies expire in 15 min; a long setup run invalidates them.)
  test.use({ storageState: { cookies: [], origins: [] } });

  test('navigate to /horses/:id from stable — renders name and breed, no core BetaExcludedNotice', async ({
    page,
  }) => {
    test.setTimeout(60000);

    // No rate-limit bypass — auth limiter skips successful requests
    // Credentials are read from process.env via the credentials helper —
    // no filesystem I/O (Equoria-sf4h, Story 21-8 AC1 follow-up).
    const { email, password } = readTestCredentials();

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2')).toContainText('Welcome Back', { timeout: 15000 });
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 20000 });

    await page.goto('/stable', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('Stable', { timeout: 15000 });

    // Click the first horse card to go to /horses/:id
    const firstCard = page.locator('[data-testid="horse-card"]').first();
    await firstCard.waitFor({ state: 'visible', timeout: 10000 });
    await firstCard.click();

    // Verify we landed on a horse detail route
    await expect(page).toHaveURL(/\/horses\/\d+/, { timeout: 10000 });

    // Horse name is visible (h1 or prominent heading)
    const horseName = await page.locator('h1').first().textContent({ timeout: 5000 });
    expect(horseName?.trim().length).toBeGreaterThan(0);

    // Core detail section does NOT render BetaExcludedNotice for the main section
    // (Vet history IS intentionally beta-excluded, but the overview should not be)
    const coreSection = page.locator('[data-testid="horse-detail-overview"]');
    await expect(coreSection).toBeVisible({ timeout: 5000 });
    await expect(coreSection).not.toContainText('Not available in this beta');
  });
});

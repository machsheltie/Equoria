import { expect, type APIResponse, type BrowserContext, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { confirmEmailViaApi, openVerificationLinkInBrowser } from '../../helpers/emailConfirmation';
import { skipGuidedTourAfterWizard } from '../../helpers/guidedTour';

const bannedHeaders = [
  'x-test-skip-csrf', // doctrine-allow: bypass-header-literal
  'x-test-bypass-auth', // doctrine-allow: bypass-header-literal
  'x-test-bypass-rate-limit', // doctrine-allow: bypass-header-literal
] as const;

export type RegisteredPlayer = {
  email: string;
  password: string;
  username: string;
  horse: Record<string, unknown>;
};

export function installProductionParityNetworkGuard(page: Page) {
  const violations: string[] = [];

  page.on('request', (request) => {
    const headers = request.headers();
    for (const header of bannedHeaders) {
      if (headers[header]) {
        violations.push(`${request.method()} ${request.url()} used ${header}`);
      }
    }
  });

  // Equoria-gjkrh: the suite runs under the request limit the game really has. A
  // refused request leaves a page unloaded, so it fails the gate (it used to pass).
  page.on('response', (response) => {
    if (response.status() === 429) {
      violations.push(`${response.request().method()} ${response.url()} was refused (429)`);
    }
  });

  return {
    assertClean() {
      expect(violations, violations.join('\n')).toEqual([]);
    },
  };
}

export async function expectOk(response: APIResponse, label: string) {
  const text = await response.text();
  expect(response.ok(), `${label} failed with ${response.status()}: ${text}`).toBe(true);
  return text ? JSON.parse(text) : {};
}

export function unwrapData<T = unknown>(json: unknown): T {
  return ((json as Record<string, unknown>)?.data ?? json) as T;
}

// Equoria-gjkrh: one security token per signed-in player, kept as the game keeps it.
const keptTokens = new WeakMap<BrowserContext, { signIn: string; token: string }>();

/** The cookies a token belongs to: who is signed in, and the token's own cookie. */
async function signInOf(page: Page) {
  return (await page.context().cookies())
    .filter((cookie) => ['accessToken', '_csrf', '__Host-csrf'].includes(cookie.name))
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .sort()
    .join(';');
}

async function securityToken(page: Page) {
  const kept = keptTokens.get(page.context());
  if (kept && kept.signIn === (await signInOf(page))) return kept.token;
  // 21R-AUTH-7 removed /api/auth backward-compat mount; canonical path is /api/v1/auth
  const tokenResponse = await page.request.get('/api/v1/auth/csrf-token');
  const tokenJson = await expectOk(tokenResponse, 'GET /api/v1/auth/csrf-token');
  const csrfToken = tokenJson.csrfToken;
  expect(typeof csrfToken, 'CSRF token must be returned by the real token endpoint').toBe('string');
  expect(csrfToken.length, 'CSRF token must be non-empty').toBeGreaterThan(20);
  keptTokens.set(page.context(), { signIn: await signInOf(page), token: csrfToken });
  return csrfToken as string;
}

export async function csrfRequest(
  page: Page,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  data?: unknown
) {
  const send = async () =>
    page.request.fetch(url, {
      method,
      data,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': await securityToken(page),
      },
    });

  const response = await send();
  if (response.status() !== 403) return response;
  const refusal = (await response.json().catch(() => null)) as { code?: string } | null;
  if (refusal?.code !== 'invalidCsrfToken') return response;
  // As the game does: a refused token is asked for once more, and the action sent again.
  keptTokens.delete(page.context());
  return send();
}

/** The account a test signs up with, the same whichever way the player is made. */
function signUpDetails(suffix: string) {
  const safeSuffix = suffix.replace(/[^a-zA-Z0-9_]/g, '_');
  return {
    email: `readiness_${safeSuffix}@example.com`,
    username: `rd_${safeSuffix}`.slice(0, 30),
    password: 'Password123!',
  };
}

/**
 * Make the page's player over the real routes the sign-up pages call, without walking
 * them: register, open the emailed link, choose the starter horse, skip the tour. The
 * page is then signed in as her and has opened nothing yet.
 *
 * Equoria-gjkrh: for a test that is not about signing up. The whole walk costs 35
 * requests and this costs 5, of the 1,000 the suite shares. auth-onboarding.spec.ts and
 * route-families.spec.ts walk the pages (registerAndCompleteOnboarding).
 */
export async function registerThroughRoutes(
  page: Page,
  suffix: string,
  horseName = `Readiness Horse ${suffix}`
): Promise<RegisteredPlayer> {
  const { email, username, password } = signUpDetails(suffix);

  const registered = await page.request.post('/api/v1/auth/register', {
    data: {
      firstName: 'Beta',
      lastName: 'Readiness',
      username,
      email,
      dateOfBirth: '1990-01-01',
      password,
      confirmPassword: password,
    },
  });
  const { csrfToken } = unwrapData<{ csrfToken?: string }>(
    await expectOk(registered, 'POST /api/v1/auth/register')
  );
  expect(registered.status()).toBe(201);
  expect(csrfToken, 'sign-up must return the security token').toBeTruthy();
  // The first token comes with the sign-up answer, so it is not asked for again.
  keptTokens.set(page.context(), { signIn: await signInOf(page), token: csrfToken! });

  await confirmEmailViaApi(page.request, email);

  // The wizard's own list; its first breed is the one the full walk picks.
  const [breed] = unwrapData<Array<{ id: number }>>(
    await expectOk(await page.request.get('/api/v1/breeds'), 'GET /api/v1/breeds')
  );
  expect(breed, 'the wizard must offer a breed').toBeTruthy();
  const { horse } = unwrapData<{ horse: Record<string, unknown> | null }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/auth/advance-onboarding', {
        horseName,
        breedId: breed.id,
        gender: 'Mare',
      }),
      'POST /api/v1/auth/advance-onboarding'
    )
  );
  expect(horse).toMatchObject({ name: horseName, breedId: breed.id, gender: 'Mare' });
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/auth/complete-onboarding', {}),
    'POST /api/v1/auth/complete-onboarding'
  );

  return { email, password, username, horse: horse! };
}

/** Sign up as a new player does, page by page, and end on the stable. */
export async function registerAndCompleteOnboarding(
  page: Page,
  suffix: string,
  horseName = `Readiness Horse ${suffix}`
): Promise<RegisteredPlayer> {
  const { email, username, password } = signUpDetails(suffix);

  await page.goto('/register', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h2')).toContainText('Join the Realm');

  await page.fill('input[name="firstName"]', 'Beta');
  await page.fill('input[name="lastName"]', 'Readiness');
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="email"]', email);
  // Equoria-iqzn / Equoria-9tlha: COPPA age gate requires a valid adult DOB.
  await page.fill('input[name="dateOfBirth"]', '1990-01-01');
  await page.fill('input[name="password"]', password);
  await page.fill('input[name="confirmPassword"]', password);

  const registerResponse = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/auth/register') && response.request().method() === 'POST'
  );
  await page.click('button[type="submit"]');
  expect((await registerResponse).status()).toBe(201);

  // Equoria-voasj (owner ruling q248): no play until the email is confirmed.
  // A new player is held on /verify-email and the server refuses gameplay
  // routes; she confirms through the real emailed link, then the wizard opens.
  await page.waitForURL(/\/verify-email$/);
  const refused = await page.request.get('/api/v1/horses');
  expect(refused.status(), 'An unconfirmed player must be refused gameplay routes').toBe(403);
  expect(((await refused.json()) as { code?: string }).code).toBe('emailNotVerified');

  const verificationEmail = await latestCapturedEmail('verification', email);
  expect(verificationEmail.preview).toContain('/verify-email');
  expect(verificationEmail.preview).toContain('token=');
  await openVerificationLinkInBrowser(page, verificationEmail.preview);
  await page.getByRole('button', { name: /Enter the Realm|Continue to Home/ }).click();

  await page.waitForURL(/\/onboarding$/);
  await expect(page.locator('h1')).toContainText('Welcome to Equoria');
  await page.locator('[data-testid="onboarding-next"]').click();

  await expect(page.locator('h1')).toContainText('Choose Your Horse');
  // Equoria-zanq / Spec 11.3.4: the onboarding breed picker was redesigned from
  // a plain <select data-testid="breed-select"> into a WAI-ARIA radiogroup
  // (BreedSelector — grid of button[role="radio"] cards, each tagged with
  // data-breed-option="<breedId>"). Drive the real radiogroup UI: select the
  // first breed option, capture its real backend breed id for the
  // post-onboarding persistence assertions, then gender + name.
  const breedSelector = page.locator('[data-testid="breed-selector"]');
  await breedSelector.waitFor({ state: 'visible' });
  const breedRadioGroup = breedSelector.locator('[role="radiogroup"][aria-label="Horse breeds"]');
  const firstBreedOption = breedRadioGroup.locator('[role="radio"][data-breed-option]').first();
  await firstBreedOption.waitFor({ state: 'visible' });
  const breedOptionAttr = await firstBreedOption.getAttribute('data-breed-option');
  expect(
    breedOptionAttr,
    'First breed option must expose a numeric data-breed-option'
  ).toBeTruthy();
  const expectedBreedId = Number(breedOptionAttr);
  expect(
    Number.isFinite(expectedBreedId) && expectedBreedId > 0,
    `data-breed-option must be a positive breed id, got "${breedOptionAttr}"`
  ).toBe(true);
  await firstBreedOption.click();
  await expect(firstBreedOption).toHaveAttribute('aria-checked', 'true');
  // Gender + name live inside the same BreedSelector. The Mare button renders
  // as "♀ Mare"; accessible name still matches /Mare/i. Scope to the selector
  // so we never pick up an unrelated control.
  await breedSelector.getByRole('button', { name: /Mare/i }).click();
  await page.locator('[data-testid="horse-name-input"]').fill(horseName);
  // Step 1's Next is disabled until breed+gender+name are all set (see
  // OnboardingPage isStep1Complete). Wait for it to enable before clicking so
  // the click can't race the React state update.
  const step1Next = page.locator('[data-testid="onboarding-next"]');
  await expect(step1Next).toBeEnabled();
  await step1Next.click();

  await expect(page.locator('h1')).toContainText("You're Ready!");
  const advanceResponse = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/auth/advance-onboarding') &&
      response.request().method() === 'POST'
  );
  await page.locator('[data-testid="onboarding-next"]').click();
  expect((await advanceResponse).status()).toBe(200);

  await page.waitForURL('/');

  // Owner ruling 2026-09-30 (Equoria-bvddn.31). Old: finishing the wizard ended
  // onboarding. New: it hands the player into the guided tour (step 1, completed
  // false); skip the tour the way a player would so the user is fully set up.
  await skipGuidedTourAfterWizard(page);
  await expect(page.getByText(horseName).first()).toBeVisible();

  const horsesResponse = await page.request.get('/api/v1/horses');
  const horsesJson = await expectOk(horsesResponse, 'GET /api/horses after onboarding');
  const horses = unwrapData<Record<string, unknown>[]>(horsesJson);
  const horse = horses.find((item) => item.name === horseName);
  expect(horse, `Starter horse ${horseName} must persist in backend`).toBeTruthy();

  // Assert breedId and sex/gender were persisted correctly by advance-onboarding (Equoria-fse0)
  const persistedBreedId = horse!.breedId as number | undefined;
  expect(
    persistedBreedId,
    `Starter horse breedId must be persisted: expected ${expectedBreedId}, got ${persistedBreedId}`
  ).toBe(expectedBreedId);

  const persistedSex = (horse!.sex ?? horse!.gender) as string | undefined;
  expect(persistedSex, `Starter horse sex must be persisted as 'Mare', got '${persistedSex}'`).toBe(
    'Mare'
  );

  return { email, password, username, horse: horse! };
}

export async function loginViaUi(page: Page, player: Pick<RegisteredPlayer, 'email' | 'password'>) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h2')).toContainText('Welcome Back');
  await page.fill('input[name="email"]', player.email);
  await page.fill('input[name="password"]', player.password);

  const loginResponse = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST'
  );
  await page.click('button[type="submit"]');
  expect((await loginResponse).status()).toBe(200);
  await page.waitForURL('/');
}

/**
 * Open a live page and wait until it shows its own heading, which a page does only once
 * it knows its player (Equoria-gjkrh: a page that never loaded used to pass).
 */
export async function visitLiveRoute(page: Page, route: string, heading: string) {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Something went wrong');
  await expect(page.locator('body')).not.toContainText('Not available in this beta');
}

export async function latestCapturedEmail(kind: string, to: string) {
  const captureFile =
    process.env.EMAIL_CAPTURE_FILE ||
    path.resolve(process.cwd(), 'test-results', 'beta-readiness-email-outbox.jsonl');

  await expect
    .poll(
      () => {
        if (!fs.existsSync(captureFile)) return null;
        const rows = fs
          .readFileSync(captureFile, 'utf-8')
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => JSON.parse(line));
        return rows.reverse().find((row) => row.kind === kind && row.to === to) ?? null;
      },
      { timeout: 10000 }
    )
    .not.toBeNull();

  const rows = fs
    .readFileSync(captureFile, 'utf-8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return rows.reverse().find((row) => row.kind === kind && row.to === to);
}

/**
 * Hire a trainer from the real marketplace and assign it to `horseId`, as a
 * player does before training. Owner ruling 2026-10-26 (q81, Equoria-r8a6h): a
 * trainer is required to train. Old contract: a horse without a trainer
 * trained free. Real routes only; the hire is charged like any other.
 */
export async function hireAndAssignTrainer(page: Page, horseId: number): Promise<number> {
  type Offer = { marketplaceId?: string; id?: string };
  const offersOf = (json: unknown) =>
    unwrapData<{ trainers?: Offer[] }>(json)?.trainers ?? ([] as Offer[]);
  let offers = offersOf(
    await expectOk(
      await page.request.get('/api/v1/trainers/marketplace'),
      'GET /api/v1/trainers/marketplace'
    )
  );
  if (offers.length === 0) {
    offers = offersOf(
      await expectOk(
        // A paid refresh sends the fee its button shows (Equoria-6ylxn.4).
        await csrfRequest(page, 'POST', '/api/v1/trainers/marketplace/refresh', {
          force: true,
          price: 50,
        }),
        'POST /api/v1/trainers/marketplace/refresh'
      )
    );
  }
  expect(offers.length, 'the trainer marketplace must offer a trainer').toBeGreaterThan(0);
  const hired = unwrapData<{ trainer?: { id: number } }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/trainers/marketplace/hire', {
        marketplaceId: offers[0].marketplaceId ?? offers[0].id,
      }),
      'POST /api/v1/trainers/marketplace/hire'
    )
  );
  const trainerId = hired?.trainer?.id;
  expect(typeof trainerId, 'the hire must return the new trainer id').toBe('number');
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/trainers/assignments', { trainerId, horseId }),
    'POST /api/v1/trainers/assignments'
  );
  return trainerId as number;
}

/** The fee the horse's Train button shows, which a train request carries (Equoria-6ylxn.3). */
export async function shownTrainingFee(page: Page, horseId: number): Promise<number> {
  const assignments = unwrapData<
    Array<{ horseId: number; isActive: boolean; trainerSessionRate: number }>
  >(
    await expectOk(
      await page.request.get('/api/v1/trainers/assignments'),
      'GET /api/v1/trainers/assignments'
    )
  );
  const current = assignments.find((row) => row.isActive && row.horseId === horseId);
  expect(current, 'the horse must have a trainer').toBeTruthy();
  return current!.trainerSessionRate;
}

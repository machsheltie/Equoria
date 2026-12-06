/**
 * Groom Detail retirement regression (Equoria-car5d.2).
 *
 * Q-3A replaces the old talent tree with Staff Growth. Exercise the real
 * authenticated Groom Quarters and confirm the retired write route is gone.
 */
import { test, expect, type Page } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import crypto from 'crypto';

const seedPersonality = 'energetic';
const seedStarLevel = 'expert';
const tier1TalentId = 'playtimePro';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;
let groomId: number;

/** Open the seeded groom's detail panel on the Manage tab (real auth). */
async function openSeededGroomDetail(page: Page): Promise<void> {
  await page.goto('/grooms', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Groom Quarters').first()).toBeVisible({ timeout: 20_000 });

  const manageTab = page.locator('[data-testid="manage-tab"]');
  await expect(manageTab).toBeVisible({ timeout: 15_000 });
  await manageTab.click();

  // The seeded groom must render on the Manage tab (real GET /grooms/user/:id).
  const card = page.locator(`[data-testid="groom-card-${groomId}"]`);
  await expect(card).toBeVisible({ timeout: 20_000 });

  // Expand the detail panel and wait for a live section to appear.
  await page.locator(`[data-testid="groom-detail-toggle-${groomId}"]`).click();
  await expect(page.locator(`[data-testid="groom-assignment-log-section-${groomId}"]`)).toBeVisible(
    {
      timeout: 15_000,
    }
  );
}

test.describe.serial('Groom Detail without the retired talent tree (Equoria-car5d.2)', () => {
  test.beforeAll(async () => {
    prisma = await loadE2ePrisma();

    const email = process.env.E2E_TEST_EMAIL;
    if (!email) {
      throw new Error(
        'E2E_TEST_EMAIL missing — tests/e2e/global-setup.ts must run before this spec.'
      );
    }
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user?.id) {
      throw new Error(`Could not resolve E2E user id for ${email}`);
    }

    const groom = await prisma.groom.create({
      data: {
        name: `TestFixture-TalentGroom-${crypto.randomBytes(4).toString('hex')}`,
        speciality: 'foalCare',
        personality: seedPersonality,
        starLevel: seedStarLevel,
        skillLevel: 'master',
        userId: user.id,
        isActive: true,
      },
      select: { id: true, personality: true, starLevel: true },
    });
    groomId = groom.id;
    expect(groom.personality, 'seeded groom has the expected personality').toBe(seedPersonality);
    expect(groom.starLevel, 'seeded groom must be at the top level').toBe(seedStarLevel);
  });

  test.afterAll(async () => {
    if (!prisma || !groomId) return;
    // Scoped, id-based cleanup (Constitution §3).
    await prisma.groom.delete({ where: { id: groomId } });
  });

  test('shows assignment history and discoveries without the talent tree', async ({ page }) => {
    test.setTimeout(90_000);

    await openSeededGroomDetail(page);
    await expect(page.getByTestId(`groom-discovery-section-${groomId}`)).toBeVisible();
    await expect(page.getByTestId('groom-talent-tree')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Talents', exact: true })).toHaveCount(0);
  });

  test('the retired talent selection route returns the generic 404', async ({ page }) => {
    const csrfRes = await page.request.get('/api/v1/auth/csrf-token');
    expect(csrfRes.ok(), 'CSRF token fetch must succeed').toBe(true);
    const csrfJson = await csrfRes.json();
    const csrfToken: string = csrfJson?.data?.csrfToken ?? csrfJson?.csrfToken ?? '';
    expect(csrfToken, 'CSRF token must be present').toBeTruthy();

    const res = await page.request.post(`/api/v1/grooms/${groomId}/talents/select`, {
      data: { tier: 'tier1', talentId: tier1TalentId },
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    });
    expect(res.status()).toBe(404);
    expect(await res.json()).toMatchObject({ success: false, message: 'Route not found' });
  });
});

/**
 * Parade, entry to ribbon (Equoria-njrrq).
 *
 * One player brings their horse to an open game Parade from the Parades tab, puts
 * the store decoration they own on it, enters with one click (the fee is on the
 * button), and after parade night sees the ribbon in the show's results and on
 * the horse's show record.
 *
 * Real backend and database, no interception. The starting state is made the way
 * the game makes it: the player registers through the UI, hires and assigns a
 * rider and a groom and buys the decoration over the player routes, and the
 * Parade is opened by createEventParade (only the game and clubs hold Parades).
 * Parade night is executeClosedShows, the function the nightly job calls, narrowed
 * to this one show and given a run clock just past its close, so no stored date
 * or result is written by the test.
 */

import { test, expect } from '@playwright/test';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';
import {
  csrfRequest,
  expectOk,
  installProductionParityNetworkGuard,
  registerAndCompleteOnboarding,
  unwrapData,
} from './support/prodParity';

const entryFee = 250;
const hourMs = 60 * 60 * 1000;

// Equoria-8w3ax.2: the client and the services load only after the test-database
// guard passed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;
const seeded: { email?: string; showId?: number; themeId?: number } = {};

test.beforeAll(async () => {
  prisma = await loadE2ePrisma();
});

test.afterAll(async () => {
  // loadE2ePrisma() refused (or never ran): nothing to clean up or disconnect.
  if (!prisma) return;
  try {
    if (seeded.showId) {
      const showId = seeded.showId;
      await prisma.competitionResult.deleteMany({ where: { showId } });
      await prisma.showEntry.deleteMany({ where: { showId } });
      await prisma.show.deleteMany({ where: { id: showId } });
    }
    if (seeded.themeId) {
      await prisma.seasonalTheme.deleteMany({ where: { id: seeded.themeId } });
    }
    if (seeded.email) {
      const user = await prisma.user.findUnique({ where: { email: seeded.email } });
      if (user) {
        const userId = user.id;
        await prisma.horse.deleteMany({ where: { userId } });
        await prisma.rider.deleteMany({ where: { userId } });
        await prisma.groom.deleteMany({ where: { userId } });
        await prisma.userTransaction.deleteMany({ where: { userId } });
        await prisma.user.delete({ where: { id: userId } });
      }
    }
  } finally {
    await prisma.$disconnect();
  }
});

test('a horse enters an open Parade from the Parades tab and wins its ribbon', async ({ page }) => {
  const guard = installProductionParityNetworkGuard(page);
  const stamp = Date.now();
  const horseName = `Parade Horse ${stamp}`;
  const showName = `E2E Parade ${stamp}`;
  seeded.email = `readiness_${stamp}_parade@example.com`;

  const player = await registerAndCompleteOnboarding(page, `${stamp}_parade`, horseName);
  const horseId = Number(player.horse.id);

  // Before anything is written directly: the server this run started and the test
  // process use the same database (the player just registered is in it).
  const account = await prisma.user.findUnique({ where: { email: player.email } });
  expect(account, 'the server under test must use the test database').toBeTruthy();
  const [{ database }] = await prisma.$queryRaw`SELECT current_database() AS database`;
  console.log(`[parade] server and test share database ${database}`);

  // ── The horse's rider, groom and one owned store decoration ───────────────
  const riders = unwrapData<{ riders: Array<{ marketplaceId: string; weeklyRate: number }> }>(
    await expectOk(await page.request.get('/api/v1/riders/marketplace'), 'rider marketplace')
  ).riders;
  expect(riders.length, 'the rider marketplace must offer a rider').toBeGreaterThan(0);
  const cheapest = riders.reduce((a, b) => (b.weeklyRate < a.weeklyRate ? b : a));
  const { rider } = unwrapData<{ rider: { id: number; firstName: string; lastName: string } }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/riders/marketplace/hire', {
        marketplaceId: cheapest.marketplaceId,
      }),
      'hire rider'
    )
  );
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/riders/assignments', { riderId: rider.id, horseId }),
    'assign rider'
  );
  const grooms = unwrapData<{ grooms: Array<{ marketplaceId: string }> }>(
    await expectOk(await page.request.get('/api/v1/groom-marketplace'), 'groom marketplace')
  ).grooms;
  expect(grooms.length, 'the groom marketplace must offer a groom').toBeGreaterThan(0);
  const { groom } = unwrapData<{ groom: { id: number; name: string } }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/groom-marketplace/hire', {
        marketplaceId: grooms[0].marketplaceId,
      }),
      'hire groom'
    )
  );
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/groom-assignments', {
      groomId: groom.id,
      horseId,
      replacePrimary: true,
    }),
    'assign groom'
  );
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/tack-shop/purchase', { itemId: 'show-ribbon' }),
    'buy the Show Ribbon decoration'
  );

  // ── An open game Parade (the game opens them under a published theme) ──────
  const { gameMonthKey } = await import('../../../backend/utils/gameTime.mjs');
  const { createEventParade } =
    await import('../../../backend/modules/competition/shows/eventParadeService.mjs');
  const monthKey = gameMonthKey(new Date());
  if (!(await prisma.seasonalTheme.findUnique({ where: { monthKey } }))) {
    const theme = await prisma.seasonalTheme.create({
      data: { monthKey, name: 'E2E Parade Theme', status: 'published', publishedAt: new Date() },
    });
    seeded.themeId = theme.id;
  }
  const show = await createEventParade({ name: showName, discipline: 'Dressage', entryFee });
  seeded.showId = show.id;

  // ── Enter from the Parades tab ─────────────────────────────────────────────
  await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: /Parades/ }).click();
  await page.getByRole('button', { name: `Choose a horse for ${showName}` }).click();

  const entry = page.getByRole('dialog', { name: showName });
  await expect(entry).toContainText("Held by the game's monthly event");
  const choice = entry.getByRole('radio', { name: new RegExp(horseName) });
  await expect(choice).toBeChecked();
  await expect(choice).toHaveAccessibleName(/Ready/);
  const turnout = entry.getByRole('region', { name: `${horseName}'s turnout` });
  await expect(turnout).toContainText(`Ridden by ${rider.firstName} ${rider.lastName}`);
  await expect(turnout).toContainText(`Groomed by ${groom.name}`);
  await turnout
    .getByRole('list', { name: 'Decorations you own' })
    .getByRole('listitem')
    .filter({ hasText: 'Show Ribbon' })
    .getByRole('button', { name: 'Put on' })
    .click();
  await expect(turnout.getByTestId('parade-worn')).toContainText('Show Ribbon');
  await expect(turnout).toContainText('1 of 4 places');

  const enterRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/v1/competition/enter')) {
      enterRequests.push(request.url());
    }
  });
  const before = await prisma.user.findUnique({ where: { id: account.id } });
  await entry.getByRole('button', { name: `Enter for ${entryFee} EQ` }).click();
  await expect(entry.getByRole('status')).toContainText(`${horseName} is on the list`);
  expect(enterRequests, 'one click sends one entry').toHaveLength(1);
  const after = await prisma.user.findUnique({ where: { id: account.id } });
  expect(before.money - after.money, 'the fee on the button is what was charged').toBe(entryFee);

  // ── Parade night: the nightly job's own settlement ────────────────────────
  const { executeClosedShows } =
    await import('../../../backend/modules/competition/shows/showExecutionService.mjs');
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    now: new Date(show.closeDate.getTime() + hourMs),
  });
  const result = await prisma.competitionResult.findFirst({
    where: { showId: show.id, horseId },
    select: { placement: true, scoreInputs: true },
  });
  expect(result, 'parade night must record a result').toBeTruthy();
  expect(result.scoreInputs.decorations).toEqual({
    gateOpen: true,
    worn: ['show-ribbon'],
    points: 2.5,
  });

  // ── The ribbon in the results (a field of one takes 1st: Blue) ────────────
  await page.goto('/competition-results', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: `View details for ${showName}` }).click();
  await page.getByRole('button', { name: 'Close prize notification' }).click();
  const results = page.getByRole('dialog', { name: showName });
  await expect(results.getByRole('row').filter({ hasText: horseName })).toContainText(
    'Blue ribbon'
  );

  // ── And on the horse's show record ────────────────────────────────────────
  await page.goto(`/horses/${horseId}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Show Results' }).click();
  const record = page
    .getByRole('region', { name: 'Show results' })
    .getByRole('listitem')
    .filter({ hasText: showName });
  await expect(record).toContainText('Parade');
  await expect(record).toContainText('1st');
  await expect(record).toContainText('Blue ribbon');

  guard.assertClean();
});

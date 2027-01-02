/* Throwaway: before/after pictures of where the keyboard rests, and where the words stand. */
import { expect, type Locator, type Page } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { drawn, pressByKeyboard, test } from './fixtures/keyboardPlayers';
import { seedOwnedHorses } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { makeHorseReadyToTrain, removeFixtureTrainer } from './fixtures/trainingReadiness';
import { csrfMutate } from './helpers/api';
import type { SeededPlayerSession } from './fixtures/seededPlayer';
import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../backend/utils/gameTime.mjs';

type Call<T = unknown> = (args: object) => Promise<T>;
interface Db {
  horse: { findUniqueOrThrow: Call<{ breedId: number }>; update: Call };
  groomEngagement: { updateMany: Call };
  groomSalaryPayment: { updateMany: Call };
}
const db = async () => (await loadE2ePrisma()) as unknown as Db;
const say = (data: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(
    status === 200 ? { success: true, data } : { success: false, message: 'x', ...(data as object) }
  ),
});
const stub = (page: Page, path: string, method: string, answer: () => ReturnType<typeof say>) =>
  page.route(
    (url) => url.pathname === path,
    async (route) =>
      route.request().method() === method ? route.fulfill(answer()) : route.fallback()
  );

/** Where the words and their box stand, whether the keyboard is there, and a close picture. */
async function picture(page: Page, name: string, line: Locator) {
  await expect(line).toBeVisible();
  await line.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await drawn(page);
  const at = await line.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = (b: DOMRect) => [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 10) / 10);
    return {
      focused: document.activeElement === el,
      ring: el.matches(':focus-visible'),
      words: r(range.getBoundingClientRect()),
      box: r(el.getBoundingClientRect()),
    };
  });
  console.log(`AT ${name} ${JSON.stringify(at)}`);
  const view = page.viewportSize()!;
  const [x, y, , h] = at.box;
  const left = Math.max(0, Math.min(x - 40, view.width - 760));
  const top = Math.max(0, y - 100);
  await page.screenshot({
    path: `test-results/shots/${name}.png`,
    clip: {
      x: left,
      y: top,
      width: Math.min(760, view.width - left),
      height: Math.min(h + 160, view.height - top),
    },
  });
}

async function groomToPay(player: SeededPlayerSession): Promise<number> {
  const offers = await player.request.get('/api/v1/groom-marketplace');
  const marketplaceId = (await offers.json()).data.grooms[0].marketplaceId;
  const hired = await csrfMutate(player, 'POST', '/api/v1/groom-marketplace/hire', {
    marketplaceId,
  });
  const groomId = (await hired.json()).data.groom.id as number;
  const lastWeek = startOfGameDayIndex(gameDayIndex(startOfGameWeek(new Date(), 0)) - 7);
  const { groomEngagement, groomSalaryPayment } = await db();
  await groomEngagement.updateMany({ where: { groomId }, data: { startedAt: lastWeek } });
  await groomSalaryPayment.updateMany({
    where: { groomId },
    data: { paymentDate: lastWeek, createdAt: lastWeek, weekKey: gameDateKey(lastWeek) },
  });
  return groomId;
}

for (const [name, width] of [
  ['desk', 1280],
  ['phone', 390],
] as const) {
  test(`paid ${name}`, async ({ page, player }) => {
    await page.setViewportSize({ width, height: 844 });
    const groomId = await groomToPay(player);
    await page.goto('/staff');
    await pressByKeyboard(page, page.getByTestId(`pay-groom-${groomId}`));
    const paid = page.getByTestId(`staff-groom-${groomId}`).getByText('Paid this week');
    await picture(page, `pay-paid-line-${name}`, paid);
  });

  test(`trained ${name}`, async ({ page, player }) => {
    await page.setViewportSize({ width, height: 844 });
    const horseId = player.starterHorseId;
    await markHorseFedTwoDaysAgo(horseId);
    const trainerId = await makeHorseReadyToTrain(horseId);
    try {
      await page.goto(`/horses/${horseId}?tab=training`);
      await page.getByRole('button', { name: /select dressage/i }).click();
      await pressByKeyboard(page, page.getByTestId('train-button'));
      await expect(page.getByTestId('training-status-cooldown')).toBeVisible();
      await picture(page, `train-status-line-${name}`, page.getByTestId('training-status-line'));
    } finally {
      await removeFixtureTrainer(trainerId);
    }
  });
}

const nimbus = {
  id: 999001,
  name: 'Nimbus',
  breed: 'Arabian',
  age: 5,
  sex: 'Mare',
  color: 'Bay',
  owner: { username: 'Someone' },
  imageUrl: null,
  stats: { speed: 10, stamina: 10, agility: 10 },
  revealedTraits: { positive: [], negative: [] },
  sale: { price: 100 },
  stud: null,
};

test('buy refused, button off', async ({ page }) => {
  await stub(page, '/api/v1/marketplace/search', 'GET', () =>
    say({ horses: [nimbus], pagination: { page: 1, limit: 20, totalPages: 1, total: 1 } })
  );
  await stub(page, '/api/v1/marketplace/buy/999001', 'POST', () =>
    say({ code: 'priceChanged', data: { currentPrice: 9_000_000 } }, 409)
  );
  await page.goto('/marketplace/horses');
  await page.getByRole('button', { name: 'Buy Nimbus' }).click();
  await pressByKeyboard(page, page.getByRole('button', { name: /buy now/i }));
  const words = page.getByTestId('listing-detail-dialog').getByRole('alert');
  await expect(words).toBeVisible();
  await picture(page, 'buy-refusal', words.locator('xpath=..'));
});

for (const how of ['keys', 'mouse'] as const) {
  test(`enter refused ${how}`, async ({ page }) => {
    await stub(page, '/api/v1/competition', 'GET', () =>
      say([
        {
          id: 999101,
          name: 'Moonlit Conformation Classic',
          discipline: 'Conformation',
          date: '2030-01-01T00:00:00Z',
          entryFee: 250,
          prizePool: 0,
          status: 'open',
          showType: 'conformation',
        },
      ])
    );
    await page.route('**/api/v1/competition/conformation/eligibility/**', (route) =>
      route.fulfill(
        say({
          horseId: 1,
          horseName: 'Starter',
          eligible: true,
          errors: [],
          warnings: [],
          ageClass: 'Mature',
          groomAssigned: true,
        })
      )
    );
    await page.route('**/api/v1/grooms/user/**', (route) =>
      route.fulfill(
        say([{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 'novice' }])
      )
    );
    await stub(page, '/api/v1/competition/conformation/enter', 'POST', () => say({}, 500));
    await page.goto('/competitions?tab=conformation');
    await page.getByTestId('conformation-horse-select').selectOption({ index: 1 });
    await page.getByTestId('conformation-show-select').selectOption('999101');
    await page.getByTestId('conformation-open-entry').click();
    await page.getByTestId('conformation-groom-select').selectOption('3');
    const button = page.getByTestId('conformation-entry-submit');
    await expect(button).toBeEnabled();
    if (how === 'keys') await pressByKeyboard(page, button);
    else await button.click();
    const words = page.getByTestId('conformation-entry-modal').getByRole('alert');
    await expect(words).toBeVisible();
    await picture(page, `enter-refusal-${how}`, words);
  });

  test(`fee refused ${how}`, async ({ page, player }) => {
    const { horse } = await db();
    const { breedId } = await horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
    const [stallion] = await seedOwnedHorses(
      player,
      [{ breedId, name: 'Orchard Lantern', sex: 'stallion', age: 6 }],
      { requireHorseListVisibility: false }
    );
    await horse.update({
      where: { id: stallion.id },
      data: { studStatus: 'At Public Stud', studFee: 500 },
    });
    await stub(page, `/api/v1/horses/${stallion.id}/stud-listing`, 'POST', () => say({}, 500));
    await page.goto(`/horses/${stallion.id}?tab=stud-sale`);
    await page.getByLabel('Stud fee (EQ)').fill('600');
    const save = page.getByRole('button', { name: 'Save' });
    if (how === 'keys') await pressByKeyboard(page, save);
    else await save.click();
    await expect(page.locator('.stud-plaque').getByRole('alert')).toBeVisible();
    await picture(page, `fee-field-${how}`, page.getByLabel('Stud fee (EQ)'));
  });

  test(`listing refused ${how}`, async ({ page, player }) => {
    await stub(page, '/api/v1/marketplace/list', 'POST', () => say({}, 500));
    await page.goto(`/horses/${player.starterHorseId}`);
    await page.getByTestId('action-list-for-sale').click();
    await page.getByLabel('Price (EQ)').fill('500');
    const confirm = page.getByRole('button', { name: 'Confirm' });
    if (how === 'keys') await pressByKeyboard(page, confirm);
    else await confirm.click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await picture(page, `price-field-${how}`, page.getByLabel('Price (EQ)'));
  });
}

/** One stud request as the server lists it; `now` is what the next read finds. */
async function requestPage(page: Page, player: SeededPlayerSession, sex: 'stallion' | 'mare') {
  const { horse } = await db();
  const { breedId } = await horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  const [mine] = await seedOwnedHorses(player, [{ breedId, name: `Orchard ${sex}`, sex, age: 6 }], {
    requireHorseListVisibility: false,
  });
  const now = { status: 'PENDING' };
  await page.route('**/api/v1/studs/requests?**', (route) =>
    route.fulfill(
      say({
        requests: [
          {
            id: 41,
            status: now.status,
            fee: 500,
            createdAt: new Date().toISOString(),
            resolvedAt: null,
            declineReason: null,
            sire: { id: sex === 'stallion' ? mine.id : 999002, name: 'Thunder Orchard' },
            dam: { id: sex === 'mare' ? mine.id : 999003, name: 'Wren' },
            counterparty: { username: 'Maple Run' },
          },
        ],
      })
    )
  );
  await page.goto(`/horses/${mine.id}?tab=stud-sale`);
  await page.getByRole('button', { name: 'Breeding requests' }).click();
  return now;
}

test('accept said', async ({ page, player }) => {
  const now = await requestPage(page, player, 'stallion');
  await stub(page, '/api/v1/studs/requests/41/approve', 'POST', () => {
    now.status = 'COMPLETED';
    return say({ requestId: 41 });
  });
  await pressByKeyboard(page, page.getByRole('button', { name: /^Accept Wren/ }));
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
  await picture(page, 'accept-said-line', page.getByText(/^Wren is in foal to/));
});

test('accept ended', async ({ page, player }) => {
  const now = await requestPage(page, player, 'stallion');
  await stub(page, '/api/v1/studs/requests/41/approve', 'POST', () => {
    now.status = 'CANCELLED';
    return say({}, 409);
  });
  const button = page.getByRole('button', { name: /^Accept Wren/ });
  await pressByKeyboard(page, button);
  await expect(button).toHaveCount(0);
  await picture(page, 'accept-refusal', page.locator('.stud-request .tack-room__refusal'));
});

test('withdrawn', async ({ page, player }) => {
  const now = await requestPage(page, player, 'mare');
  await stub(page, '/api/v1/studs/requests/41/cancel', 'POST', () => {
    now.status = 'CANCELLED';
    return say({ requestId: 41 });
  });
  const button = page.getByRole('button', { name: 'Withdraw request' });
  await pressByKeyboard(page, button);
  await expect(button).toHaveCount(0);
  await picture(page, 'withdraw-status-line', page.locator('.stud-request__status'));
});

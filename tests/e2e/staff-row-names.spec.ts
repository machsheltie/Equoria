/**
 * The Staff page keeps every name whole beside the longest pay warnings (Equoria-fg5s6).
 *
 * A warning used to sit in the same unwrapping row as the name and the pay, so it squeezed the
 * name to "Nell A…" and pulled the pay column left. This is layout, so only a browser can see it.
 *
 * The player, the hires and the page are real. No player route sets a long name or ends an unpaid
 * week on demand, so those rows are written from this spec's own process into the test database
 * (the topBarPlayer.ts pattern).
 */

import { test, expect, type Locator, type Page } from '@playwright/test';
import { csrfMutate, hirePoolRider, makeE2ePoolRider, removeE2ePoolRider } from './helpers/api';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const groomName = 'Wilhelmina Featherstonehaugh-Cholmondeley';
const riderFirst = 'Bartholomew';
const riderLast = 'Featherstonehaugh-Cholmondeley';
const trainerFirst = 'Anastasia';
const trainerLast = 'Featherstonehaugh-Cholmondeley';

type Write = (_a: Record<string, unknown>) => Promise<unknown>;
type StaffPrisma = {
  user: { update: Write };
  groom: { update: Write };
  rider: { update: Write };
  trainer: { update: Write };
  groomEngagement: { updateMany: Write };
  groomSalaryPayment: { create: Write; deleteMany: Write };
  riderSalaryPayment: { create: Write; deleteMany: Write };
};

async function hire(
  player: SeededPlayerSession,
  market: string,
  hirePath: string,
  kind: 'groom' | 'trainer'
): Promise<number> {
  const offers = await player.request.get(market);
  expect(offers.ok(), `GET ${market}: ${await offers.text()}`).toBe(true);
  const listed = (await offers.json()).data?.[`${kind}s`]?.[0]?.marketplaceId;
  expect(listed, `${market} must offer someone`).toBeTruthy();
  const res = await csrfMutate(player, 'POST', hirePath, { marketplaceId: listed });
  expect(res.ok(), `POST ${hirePath}: ${await res.text()}`).toBe(true);
  const id = (await res.json()).data?.[kind]?.id;
  expect(Number.isInteger(id), `hire must return the new ${kind} id`).toBe(true);
  return id as number;
}

/** A Monday `weeks` weeks ago, and the pay-week key for it. */
function weeksAgo(weeks: number) {
  const date = new Date(Date.now() - weeks * 7 * 86_400_000);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  date.setUTCHours(12, 0, 0, 0);
  return { paymentDate: date, weekKey: date.toISOString().slice(0, 10) };
}

/**
 * Both were hired three weeks ago, owe an older week, have not paid this one and have no coins:
 * every warning a row can carry is showing. The hire itself pays its own week, so that goes.
 */
async function leaveUnpaid(userId: string, groomId: number, riderId: number, trainerId: number) {
  const prisma = (await loadE2ePrisma()) as StaffPrisma;
  const feeUnpaidSince = weeksAgo(2).paymentDate;
  const missed = { userId, amount: 12_500, status: 'missedInsufficientFunds', ...weeksAgo(2) };
  await prisma.groom.update({
    where: { id: groomId },
    data: { name: groomName, feeUnpaidSince },
  });
  await prisma.rider.update({
    where: { id: riderId },
    data: { firstName: riderFirst, lastName: riderLast, feeUnpaidSince },
  });
  await prisma.trainer.update({
    where: { id: trainerId },
    data: { firstName: trainerFirst, lastName: trainerLast },
  });
  await prisma.groomEngagement.updateMany({
    where: { groomId, endedAt: null },
    data: { startedAt: weeksAgo(3).paymentDate },
  });
  await prisma.groomSalaryPayment.deleteMany({ where: { groomId } });
  await prisma.riderSalaryPayment.deleteMany({ where: { riderId, userId } });
  await prisma.groomSalaryPayment.create({ data: { ...missed, groomId } });
  await prisma.riderSalaryPayment.create({ data: { ...missed, riderId } });
  await prisma.user.update({ where: { id: userId }, data: { money: 0 } });
}

/** What is wrong with one staff row as laid out. Empty when all is well. */
async function rowProblems(row: Locator, name: string, wide: boolean, normalText: boolean) {
  await expect(row.getByText(name, { exact: true })).toBeVisible();
  return row.evaluate(
    (li, { name, wide, normalText }) => {
      const problems: string[] = [];
      const box = (el: Element) => el.getBoundingClientRect();
      const [who, pay, note] = Array.from(li.children);
      const title = who.querySelector('p')!;
      if (title.scrollWidth > title.clientWidth + 1) {
        problems.push(`name cut off: ${title.clientWidth} of ${title.scrollWidth}px`);
      }
      const lines = box(title).height / parseFloat(getComputedStyle(title).lineHeight);
      if (wide && normalText && lines > 1.5) problems.push(`name squeezed onto ${lines} lines`);
      if (wide && Math.abs(box(pay).right - box(li).right) > 2) {
        problems.push(`pay column ${box(li).right - box(pay).right}px short of the row's edge`);
      }
      if (note && box(note).top < Math.max(box(who).bottom, box(pay).bottom) - 1) {
        problems.push('warning is beside the name or pay, not under them');
      }
      if (box(li).left < -1 || box(li).right > window.innerWidth + 1) {
        problems.push(`row runs off the screen: ${box(li).right} of ${window.innerWidth}px`);
      }
      for (const el of Array.from(li.querySelectorAll('p, button'))) {
        const r = box(el);
        if (r.left < box(li).left - 1 || r.right > box(li).right + 1) {
          problems.push(`outside the row: ${el.textContent}`);
        }
      }
      return problems.map((problem) => `${name}: ${problem}`);
    },
    { name, wide, normalText }
  );
}

async function openStaff(page: Page, width: number, textSize: number) {
  await page.setViewportSize({ width, height: 900 });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
  await page.goto('/staff', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('staff-leaving-warning')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  ).toBe(textSize);
}

test('staff names stay whole beside the longest pay warnings', async ({ browser }) => {
  test.setTimeout(180_000);
  const player = await createSeededPlayerSession(browser);
  let fixtureId: number | undefined;
  try {
    const groomId = await hire(
      player,
      '/api/v1/groom-marketplace',
      '/api/v1/groom-marketplace/hire',
      'groom'
    );
    // Q-DESK-873 B moved hires from private offers to the shared rider pool.
    fixtureId = await makeE2ePoolRider('Staff');
    const { id: riderId } = await hirePoolRider(
      player.request,
      (path, body) => csrfMutate(player, 'POST', path, body),
      fixtureId
    );
    const trainerId = await hire(
      player,
      '/api/v1/trainers/marketplace',
      '/api/v1/trainers/marketplace/hire',
      'trainer'
    );
    await leaveUnpaid(player.userId, groomId, riderId, trainerId);

    const page = await player.context.newPage();
    const problems: string[] = [];
    for (const textSize of [16, 32]) {
      for (const width of [1280, 1366, 1440, 390]) {
        await openStaff(page, width, textSize);
        const groomRow = page.getByTestId(`staff-groom-${groomId}`);
        await expect(page.getByTestId(`pay-rider-${riderId}`)).toBeVisible();
        await expect(groomRow).toContainText('leaves if this week ends unpaid as well');
        await expect(groomRow).toContainText('for older weeks is still owed');
        await expect(groomRow).toContainText('Not paid');
        await expect(page.getByTestId(`staff-rider-${riderId}`)).toContainText('Not paid');
        const rows: Array<[Locator, string]> = [
          [groomRow, groomName],
          [page.getByTestId(`staff-rider-${riderId}`), `${riderFirst} ${riderLast}`],
          [page.getByTestId(`staff-trainer-${trainerId}`), `${trainerFirst} ${trainerLast}`],
        ];
        for (const [row, name] of rows) {
          const found = await rowProblems(row, name, width >= 640, textSize === 16);
          problems.push(...found.map((problem) => `${width}px, ${textSize}px text, ${problem}`));
        }
      }
    }
    expect(problems).toEqual([]);
  } finally {
    try {
      if (fixtureId !== undefined) await removeE2ePoolRider(fixtureId, player.userId);
    } finally {
      await player.context.close();
    }
  }
});

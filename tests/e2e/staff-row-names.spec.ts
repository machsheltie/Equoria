/**
 * The Staff page keeps every name whole beside the longest pay warnings (Equoria-fg5s6).
 * Pay that drops under the name keeps a gap from it, and the page does not scroll sideways
 * (Equoria-w0x9k). At 320 px with large text the Pay buttons stay inside their row, and the
 * amount and "EQ" on them stay on one line.
 *
 * A warning used to sit in the same unwrapping row as the name and the pay, so it squeezed the
 * name to "Nell A…" and pulled the pay column left. This is layout, so only a browser can see it.
 *
 * The player, the hires and the page are real. No player route sets a long name or ends an unpaid
 * week on demand, so those rows are written from this spec's own process into the test database
 * (the topBarPlayer.ts pattern).
 */

import { test, expect, type Locator, type Page } from '@playwright/test';
import { staffLevelFee } from '../../backend/constants/staffLevels.mjs';
import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../backend/utils/gameTime.mjs';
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
  groomSalaryPayment: { create: Write; updateMany: Write };
  riderSalaryPayment: { create: Write; updateMany: Write };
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

/** Eastern midnight of the Sunday that starts the pay week `weeks` before this one. */
const payWeek = (weeks: number) =>
  startOfGameDayIndex(gameDayIndex(startOfGameWeek(new Date(), 0)) - 7 * weeks);
const minutesAfter = (instant: Date, minutes: number) =>
  new Date(instant.getTime() + minutes * 60_000);

/** The rows and what the page says of them belong to one pay week, so never start as it ends. */
async function stayInsideOnePayWeek(testMs: number) {
  const left = payWeek(-1).getTime() - Date.now();
  if (left > testMs) return;
  test.setTimeout(testMs + left + 1_000);
  await new Promise((resolve) => setTimeout(resolve, left + 1_000));
}

/**
 * As the game leaves them after it missed one Sunday (Q-DESK-1156 A): both were hired three weeks
 * ago, which paid that week, and the two weeks since went unpaid. The run of this Sunday, 00:07
 * Eastern, recorded both weeks and told the player, so this week is their full week to pay. A pay
 * row's `createdAt` is when the player was told. With no coins, every warning a row can carry is
 * showing, at the highest wage.
 */
async function leaveUnpaid(userId: string, groomId: number, riderId: number, trainerId: number) {
  const prisma = (await loadE2ePrisma()) as StaffPrisma;
  const starLevel = 'expert';
  const hiredAt = minutesAfter(payWeek(3), 12 * 60);
  const weekKey = gameDateKey(payWeek(3));
  const hireWeek = { paymentDate: hiredAt, createdAt: hiredAt, weekKey };
  const feeUnpaidSince = payWeek(2);
  const missed = [payWeek(2), payWeek(1)].map((paymentDate) => ({
    userId,
    amount: staffLevelFee(starLevel),
    paymentDate,
    weekKey: gameDateKey(paymentDate),
    createdAt: minutesAfter(payWeek(0), 7),
  }));
  await prisma.groom.update({
    where: { id: groomId },
    data: { name: groomName, starLevel, feeUnpaidSince },
  });
  await prisma.rider.update({
    where: { id: riderId },
    data: { firstName: riderFirst, lastName: riderLast, starLevel, hiredAt, feeUnpaidSince },
  });
  await prisma.trainer.update({
    where: { id: trainerId },
    data: { firstName: trainerFirst, lastName: trainerLast },
  });
  await prisma.groomEngagement.updateMany({
    where: { groomId, endedAt: null },
    data: { startedAt: hiredAt },
  });
  await prisma.groomSalaryPayment.updateMany({ where: { groomId, userId }, data: hireWeek });
  await prisma.riderSalaryPayment.updateMany({ where: { riderId, userId }, data: hireWeek });
  for (const week of missed) {
    await prisma.groomSalaryPayment.create({
      data: { ...week, groomId, status: 'missedInsufficientFunds' },
    });
    await prisma.riderSalaryPayment.create({ data: { ...week, riderId, status: 'missed' } });
  }
  await prisma.user.update({
    where: { id: userId },
    data: { money: 0, groomSalaryGracePeriod: feeUnpaidSince },
  });
}

/** What is wrong with one staff row as laid out (empty when all is well), and if its pay wrapped. */
async function rowLayout(row: Locator, name: string, wide: boolean, textSize: number) {
  await expect(row.getByText(name, { exact: true })).toBeVisible();
  return row.evaluate(
    (li, { name, wide, textSize }) => {
      const problems: string[] = [];
      const normalText = textSize === 16;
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
      // Pay under the name, and any warning under both, stand half a line of text apart.
      const halfLine = textSize / 2;
      const wrapped = box(pay).top >= box(who).bottom - 1;
      const payGap = box(pay).top - box(who).bottom;
      if (wrapped && Math.abs(payGap - halfLine) > 1.5) {
        problems.push(`pay is ${payGap}px under the name, not ${halfLine}px`);
      }
      if (note) {
        const noteGap = box(note).top - Math.max(box(who).bottom, box(pay).bottom);
        if (noteGap < -1) {
          problems.push('warning is beside the name or pay, not under them');
        } else if (Math.abs(noteGap - halfLine) > 1.5) {
          problems.push(`warning is ${noteGap}px under the row, not ${halfLine}px`);
        }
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
      for (const button of Array.from(li.querySelectorAll('button'))) {
        const chars: Array<{ node: Text; at: number }> = [];
        const collect = (node: Node) => {
          if (node instanceof Text) {
            for (let at = 0; at < node.data.length; at += 1) chars.push({ node, at });
          } else node.childNodes.forEach(collect);
        };
        collect(button);
        const amount = /[\d,]+\sEQ/.exec(button.textContent ?? '');
        if (!amount) {
          problems.push(`no amount on the button: ${button.textContent}`);
          continue;
        }
        const tops = chars
          .slice(amount.index, amount.index + amount[0].length)
          .filter(({ node, at }) => node.data[at].trim())
          .map(({ node, at }) => {
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + 1);
            return range.getBoundingClientRect().top;
          });
        if (Math.max(...tops) - Math.min(...tops) > 2) {
          problems.push(`"${amount[0]}" breaks onto two lines`);
        }
      }
      return { problems: problems.map((problem) => `${name}: ${problem}`), wrapped };
    },
    { name, wide, textSize }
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
  await stayInsideOnePayWeek(180_000);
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
    let wrappedBesideRoom = 0;
    for (const textSize of [16, 32]) {
      // 640 to 1023: the widths where the row is side by side and large text makes the pay wrap.
      for (const width of [1280, 1366, 1440, 320, 390, 640, 768, 1023]) {
        await openStaff(page, width, textSize);
        const groomRow = page.getByTestId(`staff-groom-${groomId}`);
        await expect(page.getByTestId(`pay-rider-${riderId}`)).toBeVisible();
        await expect(groomRow).toContainText('leaves if this week ends unpaid as well');
        await expect(groomRow).toContainText('for older weeks is still owed');
        await expect(groomRow).toContainText('Not paid');
        const riderRow = page.getByTestId(`staff-rider-${riderId}`);
        await expect(riderRow).toContainText('leaves if this week ends unpaid as well');
        await expect(riderRow).toContainText('owed from earlier weeks');
        await expect(riderRow).toContainText('Not paid');
        const rows: Array<[Locator, string]> = [
          [groomRow, groomName],
          [riderRow, `${riderFirst} ${riderLast}`],
          [page.getByTestId(`staff-trainer-${trainerId}`), `${trainerFirst} ${trainerLast}`],
        ];
        const at = `${width}px, ${textSize}px text`;
        for (const [row, name] of rows) {
          const found = await rowLayout(row, name, width >= 640, textSize);
          problems.push(...found.problems.map((problem) => `${at}, ${problem}`));
          if (width >= 640 && found.wrapped) wrappedBesideRoom += 1;
        }
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        if (over > 0) problems.push(`${at}: the page scrolls ${over}px sideways`);
      }
    }
    // Without a wrapped row the gap under the name was never looked at.
    expect(wrappedBesideRoom).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  } finally {
    try {
      if (fixtureId !== undefined) await removeE2ePoolRider(fixtureId, player.userId);
    } finally {
      await player.context.close();
    }
  }
});

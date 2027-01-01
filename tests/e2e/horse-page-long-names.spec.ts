/**
 * Long names on the horse page of a small phone (Equoria-xs1bz).
 *
 * A 40-character horse name or a 30-character player name with no spaces must
 * not make the page wider than the screen, and must be readable in full: as the
 * horse's owner and as a visitor, on every tab.
 *
 * Barn names are not drawn on this page. The pedigree chart cuts the names of
 * older generations to one line by design (each entry opens that horse), so
 * those are left out. The chart's horse and its parents wrap their names, which
 * must stay inside their own columns.
 */
import { test, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession } from './fixtures/seededPlayer';
import { seedOwnedHorses } from './fixtures/ownedHorses';
import { csrfMutate } from './helpers/api';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const widths = [320, 390, 1280];

// A control that never comes fails by its name, not by the whole test's time.
test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

/** The longest allowed name with no place to break; the stamp keeps it unique. */
const longName = (length: number, stamp: string) => 'W'.repeat(length - stamp.length) + stamp;

/** The page's words stay the same for half a second: its reads have drawn. */
async function settle(page: Page) {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await page.locator('body').innerText();
        const same = now === last && !/Loading|Opening /.test(now);
        last = now;
        return same;
      },
      { intervals: [500], timeout: 15_000 }
    )
    .toBe(true);
}

/** What sticks out of the page as it stands, at each width. */
async function measure(page: Page, where: string, problems: Set<string>) {
  console.log(`step: ${where}`);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    const found = await page.evaluate(() => {
      const view = document.documentElement.clientWidth;
      const out: string[] = [];
      const describe = (node: Element) =>
        `<${node.tagName.toLowerCase()} class="${(node.getAttribute('class') ?? '').slice(0, 70)}">`;
      const texts = [...document.querySelectorAll('body *')].flatMap((part) =>
        [...part.childNodes].filter((child) => child instanceof Text)
      );
      for (const text of texts) {
        if (!text.textContent?.includes('WWWWWWWW')) continue;
        const node = text.parentElement!;
        // Words for a screen reader only.
        if (node.closest('.sr-only, option, select') || !node.checkVisibility()) continue;
        // A name cut to one line by design. One that wraps must show every letter.
        const style = getComputedStyle(node);
        if (style.textOverflow === 'ellipsis' && style.whiteSpace === 'nowrap') continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        // The pedigree chart is drawn wider than a phone and scrolls sideways: inside it
        // the screen's edge does not count, and a name stays within its own column.
        const chart = node.closest('.studbook-chart__scroll');
        const column = chart && node.closest('.studbook-root, .studbook-place');
        let left = chart ? -Infinity : 0;
        let right = chart ? Infinity : view;
        for (let box: Element | null = node; box && box !== chart; box = box.parentElement) {
          if (box === document.body) continue;
          if (box !== column && getComputedStyle(box).overflowX === 'visible') continue;
          const edges = box.getBoundingClientRect();
          left = Math.max(left, edges.left);
          right = Math.min(right, edges.right);
        }
        const cut = [...range.getClientRects()].filter(
          (line) => line.width > 1 && (line.left < left - 1 || line.right > right + 1)
        );
        if (cut.length) {
          out.push(
            `name cut: ${describe(node)} to ${Math.round(Math.max(...cut.map((c) => c.right)))}, ` +
              `seen to ${Math.round(right)}: "${text.textContent.trim().slice(0, 40)}"`
          );
        }
      }
      // A pop-up or overlay that scrolls sideways by itself.
      for (const box of document.querySelectorAll('[role="dialog"], [role="dialog"] *')) {
        if (box.scrollWidth <= box.clientWidth + 1 || box.clientWidth <= 1) continue;
        if (['auto', 'scroll'].includes(getComputedStyle(box).overflowX)) {
          out.push(`pop-up slides: ${describe(box)} by ${box.scrollWidth - box.clientWidth}`);
        }
      }
      const slide = document.documentElement.scrollWidth - view;
      if (slide > 0) {
        const wide = [...document.querySelectorAll('body *')]
          .filter((part) => part.getBoundingClientRect().right > view + 1)
          .slice(0, 5)
          .map(describe);
        out.push(`page slides by ${slide}: ${wide.join(' ')}`);
      }
      return out;
    });
    for (const problem of found) {
      problems.add(`${where} @${width}: ${problem}`);
      console.log(`LONG NAME at ${where} @${width}: ${problem}`);
    }
  }
  await page.setViewportSize({ width: 320, height: 800 });
}

async function openHorse(page: Page, id: number, name: string, query = '') {
  await page.goto(`/horses/${id}${query}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible({
    timeout: 20000,
  });
  await settle(page);
}

/** Every tab the page has for this player. */
async function everyTab(page: Page, who: string, problems: Set<string>) {
  const tabs = page.getByRole('tablist', { name: 'Horse details tabs' }).getByRole('tab');
  const count = await tabs.count();
  expect(count, `${who}: tabs`).toBeGreaterThan(5);
  for (let i = 0; i < count; i += 1) {
    const label = (await tabs.nth(i).innerText()).trim();
    await tabs.nth(i).click();
    await settle(page);
    await measure(page, `${who}, ${label}`, problems);
  }
}

test('the longest names fit the horse page at 320, 390 and 1280 px', async ({ browser }) => {
  test.setTimeout(600_000);
  const stamp = String(Date.now());
  const next = (n: number) => String(Number(stamp) + n);
  const owner = await createSeededPlayerSession(browser, { username: longName(30, stamp) });
  const visitor = await createSeededPlayerSession(browser, { username: longName(30, next(1)) });
  try {
    const breeds = (await (await owner.request.get('/api/v1/breeds')).json()) as {
      data: Array<{ id: number }>;
    };
    const breedId = breeds.data[0].id;
    const names = {
      stallion: longName(40, next(2)),
      mare: longName(40, next(3)),
      foal: longName(40, next(4)),
      privateSire: longName(40, next(5)),
      retired: longName(40, next(6)),
      visitorMare: longName(40, next(7)),
    };
    const options = { requireHorseListVisibility: false };
    const [stallion, mare, foal, privateSire, retired] = await seedOwnedHorses(
      owner,
      [
        { breedId, name: names.stallion, sex: 'stallion', age: 7 },
        { breedId, name: names.mare, sex: 'mare', age: 7 },
        { breedId, name: names.foal, sex: 'mare', age: 0 },
        { breedId, name: names.privateSire, sex: 'stallion', age: 7 },
        { breedId, name: names.retired, sex: 'mare', age: 22 },
      ],
      options
    );
    const [visitorMare] = await seedOwnedHorses(
      visitor,
      [{ breedId, name: names.visitorMare, sex: 'mare', age: 7 }],
      options
    );
    const prisma = await loadE2ePrisma();
    await prisma.$transaction([
      prisma.horse.update({
        where: { id: stallion.id },
        data: { studStatus: 'At Public Stud', studFee: 500, forSale: true, salePrice: 900 },
      }),
      prisma.horse.update({
        where: { id: privateSire.id },
        data: { studStatus: 'At Private Stud', studFee: 100 },
      }),
      prisma.horse.update({
        where: { id: foal.id },
        data: { sireId: stallion.id, damId: mare.id },
      }),
      prisma.horse.update({
        where: { id: mare.id },
        data: { inFoalSinceDate: new Date(), pregnancySireId: stallion.id },
      }),
    ]);
    const asked = await csrfMutate(visitor, 'POST', `/api/v1/studs/${privateSire.id}/requests`, {
      damId: visitorMare.id,
      expectedStudFee: 100,
    });
    expect(asked.ok(), `asking: ${asked.status()} ${await asked.text()}`).toBe(true);
    const requestId = ((await asked.json()) as { data: { requestId: number } }).data.requestId;

    const problems = new Set<string>();
    const visit = await visitor.context.newPage();
    await visit.setViewportSize({ width: 320, height: 800 });
    await openHorse(visit, stallion.id, names.stallion);
    await expect(visit.getByTestId('horse-owner-line')).toContainText(owner.username);
    await measure(visit, 'visitor, first view', problems);
    await everyTab(visit, 'visitor', problems);
    await openHorse(visit, stallion.id, names.stallion, '?tab=stud-sale');
    await visit.getByRole('button', { name: `Breed to ${names.stallion} (500 EQ)` }).click();
    await expect(visit.getByLabel('Choose one of your mares')).toBeVisible();
    await measure(visit, 'visitor, mare picker', problems);
    await openHorse(visit, foal.id, names.foal, '?tab=pedigree');
    await measure(visit, 'visitor, foal pedigree', problems);
    await openHorse(visit, mare.id, names.mare, '?tab=progeny');
    await measure(visit, 'visitor, mare progeny', problems);

    const page = await owner.context.newPage();
    await page.setViewportSize({ width: 320, height: 800 });

    await openHorse(page, foal.id, names.foal);
    const card = page.getByRole('dialog');
    await expect(card).toContainText(names.stallion);
    await measure(page, 'owner, foal birth card', problems);
    await openHorse(page, foal.id, names.foal, '?tab=pedigree');
    await page.keyboard.press('Escape');
    await measure(page, 'owner, foal pedigree', problems);

    await openHorse(page, stallion.id, names.stallion);
    await measure(page, 'owner stallion, first view', problems);
    await everyTab(page, 'owner stallion', problems);
    await openHorse(page, privateSire.id, names.privateSire, '?tab=stud-sale');
    await page.getByRole('button', { name: 'Breeding requests' }).click();
    await expect(page.getByText(names.visitorMare).first()).toBeVisible();
    await measure(page, 'owner, breeding requests', problems);
    await openHorse(page, visitorMare.id, names.visitorMare, `?tab=stud-sale&request=${requestId}`);
    await expect(page.getByText(names.privateSire).first()).toBeVisible();
    await measure(page, 'owner, request from a link', problems);

    await openHorse(page, privateSire.id, names.privateSire, '?tab=stud-sale');
    await page.getByLabel('Stud fee (EQ)').fill('120');
    await page.locator('form.stud-feeset').getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText(`${names.privateSire} stands at Private Stud for 120 EQ.`)
    ).toBeVisible();
    await measure(page, 'owner, stud fee saved', problems);
    await openHorse(page, mare.id, names.mare);
    await measure(page, 'owner mare in foal, first view', problems);
    await everyTab(page, 'owner mare', problems);

    await openHorse(page, retired.id, names.retired);
    await measure(page, 'owner retired, first view', problems);
    const nominate = page.getByRole('button', { name: /to the Hall of Fame/ });
    await nominate.click();
    await expect(nominate).toBeHidden();
    await measure(page, 'owner retired, nominated', problems);

    await openHorse(page, privateSire.id, names.privateSire);
    for (const button of ['Assign Rider', 'List for Sale']) {
      await page.getByRole('button', { name: button, exact: true }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await settle(page);
      await measure(page, `owner, ${button} pop-up`, problems);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }

    const list = [...problems];
    console.log(`LONG NAMES: ${list.length} problems\n${list.join('\n')}`);
    expect(list).toEqual([]);
  } finally {
    await owner.context.close();
    await visitor.context.close();
  }
});

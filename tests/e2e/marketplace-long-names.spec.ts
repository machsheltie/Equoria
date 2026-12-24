/**
 * Long names on a small phone (Equoria-19y1z).
 *
 * A 30-character player name or a 40-character horse name with no spaces made
 * the Marketplace wider than a 320 px screen. Every place there that shows one
 * must hold it: on screen, whole, never cut off.
 *
 * The spec makes its own two players and horse, searches for that horse by name
 * and buys it, so no other spec's horses matter and it leaves nothing for sale.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession } from './fixtures/seededPlayer';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { csrfMutate } from './helpers/api';

/** The longest allowed name with no place to break; the stamp keeps it unique. */
const longName = (letter: string, length: number, stamp: string) =>
  letter.repeat(length - stamp.length) + stamp;

/** The page does not scroll sideways, and all of this text can be read. */
async function expectReadable(page: Page, text: Locator, where: string) {
  await expect(text.first(), where).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // One evaluate: the text and the page width are measured at the same instant, so
  // a pop-up that closes itself cannot leave nothing to measure and still pass.
  const seen = await text.evaluateAll((nodes) => ({
    measured: nodes.length,
    hidden: nodes.flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = [...range.getClientRects()];
      let left = 0;
      let right = document.documentElement.clientWidth;
      // A box that hides or scrolls its overflow narrows what can be seen.
      for (let box: Element | null = node; box; box = box.parentElement) {
        if (box === document.body || getComputedStyle(box).overflowX === 'visible') continue;
        const edges = box.getBoundingClientRect();
        left = Math.max(left, edges.left);
        right = Math.min(right, edges.right);
      }
      return lines
        .filter((line) => line.left < left - 1 || line.right > right + 1)
        .map(
          (line) =>
            `<${node.tagName.toLowerCase()}> text ${Math.round(line.left)}..${Math.round(line.right)}, ` +
            `seen ${Math.round(left)}..${Math.round(right)}: ${node.textContent?.slice(0, 60)}`
        );
    }),
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(seen.measured, `${where}: gone before it could be measured`).toBeGreaterThan(0);
  expect.soft(seen.hidden, `${where}: text cut off or past the edge`).toEqual([]);
  expect.soft(seen.scrollWidth, `${where}: page width`).toBeLessThanOrEqual(seen.clientWidth);
}

/** No line of the dialog's title runs under its Close button. */
async function expectClearOfClose(dialog: Locator, where: string) {
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  await expect(close, where).toBeVisible();
  const button = await close.elementHandle();
  const covered = await dialog.getByRole('heading').evaluate((title, closeButton) => {
    const range = document.createRange();
    range.selectNodeContents(title);
    const x = closeButton!.getBoundingClientRect();
    const lines = [...range.getClientRects()];
    return {
      lines: lines.length,
      under: lines
        .filter(
          (line) =>
            line.right > x.left && line.left < x.right && line.bottom > x.top && line.top < x.bottom
        )
        .map(
          (line) =>
            `title line ${Math.round(line.left)}..${Math.round(line.right)} runs under Close ` +
            `${Math.round(x.left)}..${Math.round(x.right)}`
        ),
    };
  }, button);
  expect(covered.lines, `${where}: no title text to measure`).toBeGreaterThan(0);
  expect.soft(covered.under, `${where}: Close button over the title`).toEqual([]);
}

test('the longest player and horse names fit the Marketplace at 320 px', async ({ browser }) => {
  const stamp = String(Date.now());
  const seller = await createSeededPlayerSession(browser, {
    username: longName('W', 30, stamp),
  });
  const buyer = await createSeededPlayerSession(browser, {
    // W is the widest letter; one more on the stamp keeps the two apart.
    username: longName('W', 30, String(Number(stamp) + 1)),
  });
  try {
    const breeds = (await (await seller.request.get('/api/v1/breeds')).json()) as {
      data: Array<{ id: number }>;
    };
    const horseName = longName('W', 40, stamp);
    const horse = await seedOwnedHorse(seller, {
      breedId: breeds.data[0].id,
      name: horseName,
      sex: 'Mare',
      age: 5,
    });
    const listed = await csrfMutate(seller, 'POST', '/api/v1/marketplace/list', {
      horseId: horse.id,
      price: 100,
    });
    expect(listed.ok(), `listing the horse: ${listed.status()} ${await listed.text()}`).toBe(true);

    const sellerPage = await seller.context.newPage();
    await sellerPage.setViewportSize({ width: 320, height: 800 });
    await sellerPage.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
    await sellerPage.getByTestId('tab-my-listings').click();
    await expectReadable(
      sellerPage,
      sellerPage.getByText(horseName, { exact: true }),
      'My Listings'
    );

    const page = await buyer.context.newPage();
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Search horses by name').fill(horseName);
    const row = page.getByRole('listitem').filter({ hasText: horseName });
    await expectReadable(page, row.getByRole('link', { name: horseName }), 'search row horse');
    await expectReadable(
      page,
      row.getByRole('link', { name: seller.username }),
      'search row player'
    );

    await row.getByRole('button', { name: `Buy ${horseName}` }).click();
    const dialog = page.getByTestId('listing-detail-dialog');
    await expectReadable(page, dialog.getByRole('heading', { name: horseName }), 'buy box horse');
    await expectReadable(page, dialog.getByText(seller.username), 'buy box seller');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expectClearOfClose(dialog, `buy box at ${width} px`);
    }

    await dialog.getByRole('button', { name: /Buy now for/ }).click();
    const moment = page.getByTestId('cinematic-moment-subtitle');
    await expectReadable(page, moment, 'purchase moment');
    await page.keyboard.press('Escape');
    await expect(moment).toBeHidden();

    await page.getByTestId('tab-history').click();
    await expectReadable(page, page.getByText(horseName, { exact: true }), 'buyer history horse');
    await expectReadable(page, page.getByText(`Bought from ${seller.username}`), 'bought from');

    await sellerPage.reload({ waitUntil: 'domcontentloaded' });
    await sellerPage.getByTestId('tab-history').click();
    await expectReadable(sellerPage, sellerPage.getByText(`Sold to ${buyer.username}`), 'sold to');
  } finally {
    await seller.context.close();
    await buyer.context.close();
  }
});

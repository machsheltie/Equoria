/**
 * The Sales book keeps the keyboard's place (Equoria-w6pwt).
 *
 * "Show older sales" was disabled while it loaded, and a real browser takes the
 * focus off a disabled button: after a failed load it was left on the page
 * body. A page test cannot see that, because jsdom keeps the focus.
 *
 * The server and its sales are real. The connection is the spec's own, so an
 * answer can be kept waiting or lost.
 */
import { test as base, expect } from '@playwright/test';
import { openConnection, type Connection } from './fixtures/connection';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const historyPath = '/api/v1/marketplace/history';

interface SalePrisma {
  horseSale: {
    createMany: (_args: { data: object[] }) => Promise<unknown>;
    deleteMany: (_args: { where: object }) => Promise<unknown>;
  };
}

const test = base.extend<{ seller: SeededPlayerSession; connection: Connection }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright asks for the braces
  connection: async ({}, use) => {
    const connection = await openConnection();
    await use(connection);
    await connection.close();
  },
  proxy: async ({ connection }, use) => use({ server: connection.url }),
  // Three pages of sales, newest first: 100, 100 and 1.
  seller: async ({ browser }, use) => {
    const seller = await createSeededPlayerSession(browser);
    const buyer = await createSeededPlayerSession(browser);
    const prisma = (await loadE2ePrisma()) as SalePrisma;
    const now = Date.now();
    await prisma.horseSale.createMany({
      data: Array.from({ length: 201 }, (_, index) => ({
        horseId: seller.starterHorseId,
        sellerId: seller.userId,
        buyerId: buyer.userId,
        salePrice: 1000 + index,
        horseName: `Old Sale ${index + 1}`,
        soldAt: new Date(now - index * 60_000),
      })),
    });
    await use(seller);
    await prisma.horseSale.deleteMany({ where: { sellerId: seller.userId } });
    await seller.context.close();
    await buyer.context.close();
  },
  storageState: async ({ seller }, use) => use(seller.storageStatePath),
});

test('"Show older sales" keeps the keyboard while it loads and after it fails', async ({
  page,
  connection,
}) => {
  test.setTimeout(120_000);
  let asked = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === historyPath && url.searchParams.has('cursor')) asked += 1;
  });
  await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Sales book' }).click();
  const sales = page.getByRole('dialog').locator('.sale-record');
  await expect(sales).toHaveCount(100);
  const older = page.getByRole('button', { name: 'Show older sales' });

  // While the older page is on its way.
  const held = connection.holdNextAnswer(historyPath);
  await older.focus();
  await page.keyboard.press('Enter');
  await held.arrived;
  await expect(older).toHaveAttribute('aria-busy', 'true');
  await expect.soft(older, 'focus while loading').toBeFocused();
  // A busy button takes no second press.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await older.dispatchEvent('click');
  held.release();
  await expect(sales).toHaveCount(200);
  expect(asked, 'times the older page was asked for').toBe(1);
  await expect(sales.nth(100)).toBeFocused();

  // When the older page does not arrive.
  connection.lose();
  await older.focus();
  await page.keyboard.press('Enter');
  await expect(older).toHaveAttribute('aria-busy', 'true');
  await expect.soft(older, 'focus while a doomed page loads').toBeFocused();
  const failure = page.getByRole('alert').filter({ hasText: /couldn.t load older sales/ });
  await expect(failure).toBeVisible({ timeout: 30_000 });
  await expect(older).not.toHaveAttribute('aria-busy', 'true');
  await expect.soft(older, 'focus after the failure').toBeFocused();
  await expect(sales).toHaveCount(200);
  // The same key asks again, with no hunting for the button.
  const before = asked;
  await page.keyboard.press('Enter');
  await expect.poll(() => asked, 'asked again').toBeGreaterThan(before);
});

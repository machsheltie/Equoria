/**
 * "Show older" keeps the keyboard's place (Equoria-r4j5y).
 *
 * The button was disabled while it loaded, and a real browser takes the focus
 * off a disabled button. It also goes away with the last page. A page test sees
 * neither as a browser does.
 *
 * The server and its messages are real. The connection is the spec's own, so an
 * answer can be kept waiting or lost.
 */
import { test as base, expect } from '@playwright/test';
import { openConnection, type Connection } from './fixtures/connection';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const inboxPath = '/api/v1/messages/inbox';

interface MessagePrisma {
  directMessage: {
    createMany: (_args: { data: object[] }) => Promise<unknown>;
    deleteMany: (_args: { where: object }) => Promise<unknown>;
  };
}

const test = base.extend<{ reader: SeededPlayerSession; connection: Connection }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright asks for the braces
  connection: async ({}, use) => {
    const connection = await openConnection();
    await use(connection);
    await connection.close();
  },
  proxy: async ({ connection }, use) => use({ server: connection.url }),
  // Three pages of messages, newest first: 50, 50 and 1.
  reader: async ({ browser }, use) => {
    const reader = await createSeededPlayerSession(browser);
    const writer = await createSeededPlayerSession(browser);
    const prisma = (await loadE2ePrisma()) as MessagePrisma;
    const now = Date.now();
    await prisma.directMessage.createMany({
      data: Array.from({ length: 101 }, (_, index) => ({
        senderId: writer.userId,
        recipientId: reader.userId,
        subject: `Old Letter ${index + 1}`,
        content: 'Words.',
        createdAt: new Date(now - index * 60_000),
      })),
    });
    await use(reader);
    await prisma.directMessage.deleteMany({ where: { senderId: writer.userId } });
    await reader.context.close();
    await writer.context.close();
  },
  storageState: async ({ reader }, use) => use(reader.storageStatePath),
});

test('"Show older" keeps the keyboard while it loads, past the last page and after a failure', async ({
  page,
  connection,
}) => {
  test.setTimeout(120_000);
  let asked = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === inboxPath && url.searchParams.has('cursor')) asked += 1;
  });
  await page.goto('/messages', { waitUntil: 'domcontentloaded' });
  const rows = page.getByRole('button', { name: /Old Letter \d+/ });
  await expect(rows).toHaveCount(50);
  const older = page.getByTestId('older-messages-button');

  // While the older page is on its way.
  const held = connection.holdNextAnswer(inboxPath);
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
  await expect(rows).toHaveCount(100);
  expect(asked, 'times the older page was asked for').toBe(1);
  await expect(rows.nth(50)).toBeFocused();

  // The last page takes the button away with it.
  await older.focus();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(101);
  await expect(older).toHaveCount(0);
  await expect(rows.nth(100)).toBeFocused();

  // When the older page does not arrive.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(rows).toHaveCount(50);
  connection.lose();
  await older.focus();
  await page.keyboard.press('Enter');
  await expect(older).toHaveAttribute('aria-busy', 'true');
  await expect.soft(older, 'focus while a doomed page loads').toBeFocused();
  const failure = page.getByRole('alert').filter({ hasText: "couldn't load older messages" });
  await expect(failure).toBeVisible({ timeout: 30_000 });
  await expect(older).not.toHaveAttribute('aria-busy', 'true');
  await expect(older, 'focus after the failure').toBeFocused();
});

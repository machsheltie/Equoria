import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createLedClub, removeClub } from './fixtures/clubs';
import { createSeededPlayerSession } from './fixtures/seededPlayer';

type Club = { id: number; name: string };
type ClubSession = { clubs: Club[]; storageStatePath: string };

const test = base.extend<object, { clubSession: ClubSession }>({
  clubSession: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      const suffix = player.username
        .slice(-8)
        .replace(/\d/g, (digit) => String.fromCharCode(97 + Number(digit)));
      const names = [
        `Moonlit Riders of the Northern Valley and Silver Meadows with the Equestrian Star Riders of ${suffix}`,
        'MoonlitRidersOfTheSilverMeadows'.repeat(4).slice(0, 100 - suffix.length) + suffix,
        `Riders ${suffix}`,
      ];
      const clubs: Club[] = [];
      try {
        for (const name of names) {
          clubs.push({ id: await createLedClub(player.userId, name), name });
        }
        await use({ clubs, storageStatePath: player.storageStatePath });
      } finally {
        try {
          await Promise.all(clubs.map(({ id }) => removeClub(id)));
        } finally {
          await player.context.close();
        }
      }
    },
    { scope: 'worker' },
  ],
  storageState: async ({ clubSession }, use) => {
    await use(clubSession.storageStatePath);
  },
});

test.use({ hasTouch: true });

async function openMyClub(page: Page, width: number, fontSize: number): Promise<void> {
  await page.setViewportSize({ width, height: width < 400 ? 844 : 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: fontSize } });
  await page.goto('/clubs', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'My Club', exact: true }).click();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.locator('html')).toHaveCSS('font-size', `${fontSize}px`);
}

async function expectPhoneLayout(panel: Locator, club: Club): Promise<void> {
  await expect(panel.getByText(club.name, { exact: true })).toBeVisible();
  const layout = await panel.evaluate((row, id) => {
    const [, nameBox] = row.children;
    const style = getComputedStyle(row);
    const panelRect = row.getBoundingClientRect();
    const contentWidth =
      row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const minimumNameWidth = Math.min(
      12 * parseFloat(getComputedStyle(document.documentElement).fontSize),
      contentWidth
    );
    const name = nameBox.firstElementChild!;
    const buttons = [
      row.querySelector<HTMLButtonElement>(`[data-testid="club-parade-toggle-${id}"]`)!,
      row.querySelector<HTMLButtonElement>(`[data-testid="transfer-leadership-btn-${id}"]`)!,
    ];
    const touchRects = buttons.map((button) => {
      const rect = button.getBoundingClientRect();
      const reach = getComputedStyle(button, '::after');
      return {
        top: rect.top + parseFloat(reach.top),
        bottom: rect.bottom - parseFloat(reach.bottom),
        left: rect.left + parseFloat(reach.left),
        right: rect.right - parseFloat(reach.right),
      };
    });
    const [parade, transfer] = touchRects;
    return {
      // Tolerate a fractional CSS pixel in the panel's rounded clientWidth.
      wideEnough: nameBox.getBoundingClientRect().width + 1 >= minimumNameWidth,
      nameFits: name.scrollWidth <= name.clientWidth,
      buttonLabelsFit: buttons.every((button) => {
        const label = document.createRange();
        label.selectNodeContents(button);
        const painted = label.getBoundingClientRect();
        const bounds = button.getBoundingClientRect();
        return (
          painted.left >= bounds.left &&
          painted.right <= bounds.right &&
          painted.top >= bounds.top &&
          painted.bottom <= bounds.bottom
        );
      }),
      targetsFit: touchRects.every(
        (rect) =>
          rect.top >= panelRect.top &&
          rect.bottom <= panelRect.bottom &&
          rect.left >= panelRect.left &&
          rect.right <= panelRect.right &&
          rect.bottom - rect.top >= 44 &&
          rect.right - rect.left >= 44
      ),
      targetsDoNotOverlap: parade.right <= transfer.left || parade.bottom <= transfer.top,
    };
  }, club.id);
  expect(layout).toEqual({
    wideEnough: true,
    nameFits: true,
    buttonLabelsFit: true,
    targetsFit: true,
    targetsDoNotOverlap: true,
  });
}

for (const width of [320, 375, 390]) {
  for (const fontSize of [16, 32]) {
    test(`club actions fit at ${width}px with ${(fontSize / 16) * 100}% text`, async ({
      page,
      clubSession,
    }, testInfo) => {
      await openMyClub(page, width, fontSize);
      for (const club of clubSession.clubs) {
        const panel = page.getByTestId(`my-club-${club.id}`);
        await expectPhoneLayout(panel, club);
        const overflow = await page.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          outliers: Array.from(document.querySelectorAll('body *'))
            .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
            .slice(0, 20)
            .map((el) => [el.tagName, el.getAttribute('class'), el.textContent?.slice(0, 80)]),
        }));
        expect(overflow.width, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport);

        if (
          process.env.EQUORIA_CAPTURE_MY_CLUB === '1' &&
          width === 390 &&
          fontSize === 32 &&
          club === clubSession.clubs[0]
        ) {
          await panel.scrollIntoViewIfNeeded();
          await page.screenshot({ path: testInfo.outputPath('my-club-390.png') });
        }

        const parade = panel.getByTestId(`club-parade-toggle-${club.id}`);
        const form = page.getByTestId(`club-parade-form-${club.id}`);
        await expect(parade).toHaveAttribute('aria-expanded', 'false');
        await parade.tap();
        await expect(form).toBeVisible();
        await expect(parade).toHaveAttribute('aria-expanded', 'true');
        await parade.tap();
        await expect(form).toBeHidden();
        await expect(parade).toHaveAttribute('aria-expanded', 'false');

        await panel.getByTestId(`transfer-leadership-btn-${club.id}`).tap();
        const dialog = page.getByRole('dialog', { name: 'Transfer Leadership' });
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toBeHidden();
      }
    });
  }
}

test('short club name and actions stay on one desktop line', async ({
  page,
  clubSession,
}, testInfo) => {
  await openMyClub(page, 1280, 16);
  const club = clubSession.clubs[2];
  const panel = page.getByTestId(`my-club-${club.id}`);
  await expect(panel.getByText(club.name, { exact: true })).toBeVisible();
  await expect(panel.getByTestId(`club-parade-toggle-${club.id}`)).toBeVisible();
  await expect(panel.getByTestId(`transfer-leadership-btn-${club.id}`)).toBeVisible();
  const centers = await panel.evaluate((row) =>
    Array.from(row.children, (child) => {
      const rect = child.getBoundingClientRect();
      return rect.top + rect.height / 2;
    })
  );
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
  if (process.env.EQUORIA_CAPTURE_MY_CLUB === '1') {
    await page.setViewportSize({ width: 1440, height: 900 });
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('my-club-1440.png') });
  }
});

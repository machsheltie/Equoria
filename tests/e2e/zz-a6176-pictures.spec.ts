// Throwaway: pictures of the four Whisperleaf headings for Stacey. Never merged.
import { test, expect, type Locator } from '@playwright/test';
import fs from 'fs';
import { playerWithHorses } from './fixtures/playerWithHorses';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

test.use({
  storageState: { cookies: [], origins: [] },
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const state = process.env.PICTURE_STATE ?? 'after';

type Db = {
  horse: {
    findFirstOrThrow: (_a: object) => Promise<{ id: number; name: string }>;
    update: (_a: object) => Promise<unknown>;
  };
  user: {
    findUniqueOrThrow: (_a: object) => Promise<{ settings: Record<string, unknown> | null }>;
    update: (_a: object) => Promise<unknown>;
  };
};

for (const screen of [
  { width: 1366, height: 768, text: 16 },
  { width: 390, height: 844, text: 16 },
  { width: 390, height: 844, text: 32 },
]) {
  const id = screen.text > 16 ? `${screen.width}-text200` : `${screen.width}`;
  test(`pictures at ${id}`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const player = await playerWithHorses(browser, 6);
    await player.context.close();
    const db = (await loadE2ePrisma()) as Db;
    const mare = await db.horse.findFirstOrThrow({
      where: { userId: player.userId, name: 'Meadow 1' },
    });
    const stallion = await db.horse.findFirstOrThrow({
      where: { userId: player.userId, name: 'Meadow 2' },
    });
    await db.horse.update({
      where: { id: mare.id },
      data: {
        epigeneticModifiers: { positive: ['adaptable', 'resilient'], negative: [], hidden: [] },
      },
    });
    // A new player for the welcome card. Step 11 is past the guided tour, so the
    // tour's own card is left out of the picture.
    const { settings } = await db.user.findUniqueOrThrow({ where: { id: player.userId } });
    await db.user.update({
      where: { id: player.userId },
      data: {
        settings: {
          ...(settings ?? {}),
          completedOnboarding: false,
          onboardingStep: 11,
          welcomeSeen: true,
        },
      },
    });

    await page.setViewportSize(screen);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    await page.goto('/login');
    await page.locator('#email').fill(player.email);
    await page.locator('#password').fill('Password123!');
    await page.getByRole('button', { name: 'Enter', exact: true }).click();
    await expect(page.getByTestId('horse-card').first()).toBeVisible({ timeout: 30000 });

    const shot = async (place: string, heading: Locator) => {
      await expect(heading).toBeVisible({ timeout: 30000 });
      await page.waitForFunction(() => [...document.images].filter((i) => { const b = i.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.width > 0; }).every((i) => i.complete), undefined, { timeout: 30000 });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await heading.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
        el.setAttribute('data-pictured', 'yes');
      });
      await page.waitForTimeout(1200);
      const measured = await heading.evaluate((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return {
          words: el.textContent,
          family: style.fontFamily,
          size: style.fontSize,
          weight: style.fontWeight,
          left: Math.round(box.left),
          right: Math.round(box.right),
          height: Math.round(box.height),
          cutOff: el.scrollWidth > el.clientWidth + 1,
          pageSideways: document.documentElement.scrollWidth > window.innerWidth,
          accentLoaded: [...document.fonts].some(
            (face) => face.family.includes('Whisperleaf') && face.status === 'loaded'
          ),
        };
      });
      // The face Chromium really drew the letters with, not the one asked for.
      const { root } = await session.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await session.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: '[data-pictured="yes"]',
      });
      const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
      await heading.evaluate((el) => el.removeAttribute('data-pictured'));
      const line = { state, screen: id, place, ...measured, drawnWith: fonts };
      console.log('MEASURED', JSON.stringify(line));
      fs.mkdirSync('shots', { recursive: true });
      fs.appendFileSync(`shots/${state}-measured.jsonl`, `${JSON.stringify(line)}\n`);
      await page.screenshot({ path: `shots/${state}-${id}-${place}.png` });
      if (state === 'after') {
        expect(fonts.map((f) => f.familyName).join()).toMatch(/whisperleaf/i);
      }
    };

    await page.goto('/');
    await shot('1-adventure', page.getByRole('heading', { name: 'Your Adventure Begins' }));
    await page.goto(`/horses/${mare.id}?tab=genetics`);
    await shot('2-traits', page.getByRole('heading', { name: 'Trait Discovery' }));
    await page.goto('/tack-shop');
    await shot('3-made-by-players', page.getByRole('heading', { name: 'Made by players' }));
    await page.goto(`/horses/${stallion.id}?tab=stud-sale`);
    await shot('4-stud-sale', page.getByRole('heading', { name: 'Stud & Sale' }));
  });
}

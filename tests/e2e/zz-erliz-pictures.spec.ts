// Throwaway: pictures of the plate for Stacey. Never merged.
import { test, expect } from '@playwright/test';
import { playerWithHorses } from './fixtures/playerWithHorses';

test.use({
  storageState: { cookies: [], origins: [] },
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

for (const screen of [
  { width: 1366, height: 768, text: 16 },
  { width: 390, height: 844, text: 16 },
  { width: 320, height: 568, text: 16 },
  { width: 320, height: 568, text: 32 },
]) {
  const id = screen.text > 16 ? `${screen.width}-large-text` : `${screen.width}`;
  test(`pictures at ${id}`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const player = await playerWithHorses(browser, 8);
    await player.context.close();
    await page.setViewportSize(screen);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
    await page.goto('/login');
    await page.locator('#email').fill(player.email);
    await page.locator('#password').fill('Password123!');
    await page.getByRole('button', { name: 'Enter', exact: true }).click();
    await expect(page.getByTestId('horse-card').first()).toBeVisible();
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      if (screen.text > 16) {
        const part = name.includes('refused') ? '.stable-plate__refused' : '.stable-plate__body';
        await page.locator(part).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      }
      await page.waitForTimeout(800);
      await page.screenshot({ path: `shots/${id}-${name}.png` });
    };
    const field = page.getByRole('textbox', { name: 'Stable name' });

    await shot('1-before');
    await page.getByRole('button', { name: 'Name your stable' }).click();
    await shot('2-editing');
    await field.fill('ab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await shot('3-refused');
    await field.fill('Moonrise Meadows');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Rename your stable' })).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await shot('4-named');
    await page.getByRole('button', { name: 'Rename your stable' }).click();
    await shot('5-renaming');
    await field.fill('Wildflower Hollow Moonlit Meadows Stable');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Rename your stable' })).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await shot('6-long-name');
  });
}

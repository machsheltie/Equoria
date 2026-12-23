/**
 * Refine Roster in a real browser (Equoria-1sx3d.8; wireframe F4): what only
 * layout can show. The bays keep their width beside the board, nothing is cut or
 * covered at any size, and closing gives the roster back where it was. Its own
 * words are the approved page's (Q-DESK-1108 A): "Refine", "Close", "← Back".
 */
import { test, expect, type Page } from '@playwright/test';
import { makeStable, openRosterHarness, screenName, type Screen } from './helpers/rosterPage';

test.use({ storageState: { cookies: [], origins: [] } });

const breeds = ['American Saddlebred', 'Arabian', 'Dutch Harness Horse (KWPN)', 'Shire'];
const healths = ['Excellent', 'Very Good', 'Good', 'Fair', 'Bad'];

/** All sorts of horses, with every choice the board can hold. */
function makeRefineStable(count: number) {
  const { horses, trainable } = makeStable(count);
  const kinds = [
    { sex: 'Mare', ageYears: 7 },
    { sex: 'Stallion', ageYears: 9 },
    { sex: 'Filly', ageYears: 1 },
    { sex: 'Mare', ageYears: 22 },
  ];
  return {
    horses: horses.map((horse, index) => ({
      ...horse,
      ...kinds[index % 4],
      breed: { id: index % 4, name: breeds[index % 4] },
      healthStatus: healths[index % 5],
      temperament: index % 3 ? 'Spirited' : 'Calm',
      lastFedDate: index % 3 ? horse.lastFedDate : null,
    })),
    trainable,
    assignments: [{ id: 1, riderId: 7, horseId: 1, riderName: 'Mirabel Ashdown', isActive: true }],
  };
}

const board = (page: Page) => page.getByRole('region', { name: 'Refine', exact: true });
const refine = (page: Page) => page.getByRole('button', { name: 'Refine Roster' });

async function openRoster(page: Page, screen: Screen, { count = 24, link = '' } = {}) {
  await openRosterHarness(page, screen, 'mountRefineRoster', makeRefineStable(count), link);
  await expect(page.getByRole('heading', { name: 'Stable: Horse Roster' })).toBeAttached();
}

const screens: Screen[] = [
  { width: 320, height: 568 },
  { width: 320, height: 568, text: 32 },
  { width: 375, height: 667 },
  { width: 375, height: 667, text: 32 },
  { width: 768, height: 1024 },
  { width: 768, height: 1024, text: 32 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1280, height: 800, text: 20 },
  { width: 1280, height: 800, text: 32 },
];

test.describe('everything on it is seen and reached', () => {
  for (const screen of screens) {
    test(`going through it with Tab, at ${screenName(screen)}`, async ({ page }, testInfo) => {
      await openRoster(page, screen);
      await refine(page).click();
      await expect(page.getByRole('heading', { name: 'Refine', exact: true })).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath('refine.png') });

      const scrolled = await page.evaluate(() => scrollY);
      const bad: string[] = [];
      const seen: string[] = [];
      for (let step = 0; step < 40; step += 1) {
        await page.keyboard.press('Tab');
        const found = await page.evaluate(() => {
          const focused = document.activeElement as HTMLElement;
          const region = document.querySelector('.refine-board, .refine-view')!;
          if (!region.contains(focused)) return null;
          const shown = focused.closest('.refine-choice') ?? focused;
          const box = shown.getBoundingClientRect();
          const name = (shown.textContent || focused.id).slice(0, 40);
          // Its top and foot must be what is drawn there, not a bar over it.
          const covered = [box.top + 2, box.bottom - 2].some((y) => {
            const top = document.elementFromPoint(box.left + box.width / 2, y);
            return !top || !(shown.contains(top) || top.contains(shown));
          });
          // How tall it is to a finger or a mouse. A top button may be drawn smaller
          // than it can be pressed; a row or a field is drawn as tall as that.
          const isButton = focused.matches('.roster-control');
          const middle = box.top + box.height / 2;
          const reach = (way: 1 | -1) => {
            let far = 0;
            while (far < 60) {
              const at = document.elementFromPoint(box.left + box.width / 2, middle + way * far);
              if (!at || !shown.contains(at)) break;
              far += 0.5;
            }
            return far;
          };
          const press = isButton ? reach(-1) + reach(1) : box.height;
          return { name, covered, press };
        });
        if (!found) break;
        seen.push(found.name);
        if (found.covered) bad.push(`${found.name}: covered`);
        // Half a pixel each way is rounding.
        if (found.press < 43) bad.push(`${found.name}: ${found.press} px to press`);
      }
      expect(seen.length).toBeGreaterThanOrEqual(6);
      expect(bad).toEqual([]);
      if (screen.width < 1024) expect(await page.evaluate(() => scrollY)).toBe(scrolled);

      const cut = await page.evaluate(() => {
        const region = document.querySelector('.refine-board, .refine-view')!;
        const words = '.refine-choice__words, legend, label, h2, p:not(.roster-spoken), button';
        return [...region.querySelectorAll<HTMLElement>(words)]
          .filter((each) => each.scrollWidth > each.clientWidth + 1 && each.clientWidth > 1)
          .map((each) => each.textContent);
      });
      expect.soft(cut, 'cut words').toEqual([]);
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(wide, 'sideways').toBeLessThanOrEqual(0);
    });
  }
});

test('a choice that would leave no horse is dimmed, and only such a choice', async ({ page }) => {
  for (const width of [375, 1280]) {
    await openRoster(
      page,
      { width, height: 800 },
      { link: '?barn=mares&health=needsCare&refine=open' }
    );
    const looks = await board(page).evaluate((region) => {
      const light = (element: Element) =>
        getComputedStyle(element)
          .color.match(/[\d.]+/g)!
          .slice(0, 3)
          .reduce((sum, part) => sum + Number(part), 0);
      const choices = [...region.querySelectorAll('.refine-choice:not(:has(:checked))')].map(
        (choice) => ({
          count: parseInt(choice.querySelector('.refine-choice__count')!.textContent!, 10),
          lights: ['words', 'count'].map((part) =>
            light(choice.querySelector(`.refine-choice__${part}`)!)
          ),
        })
      );
      const options = [...region.querySelectorAll('option')]
        .filter((option) => /\(\d+\)$/.test(option.text))
        .map((option) => ({
          count: Number(/\((\d+)\)$/.exec(option.text)![1]),
          lights: [light(option)],
        }));
      return { choices, options };
    });
    for (const [kind, all] of Object.entries(looks)) {
      const none = all.filter(({ count }) => count === 0);
      const some = all.filter(({ count }) => count > 0);
      expect(none.length, kind).toBeGreaterThan(0);
      expect(some.length, kind).toBeGreaterThan(0);
      for (const part of none[0].lights.keys()) {
        const brightest = Math.max(...none.map(({ lights }) => lights[part]));
        const dullest = Math.min(...some.map(({ lights }) => lights[part]));
        expect(brightest, `${kind} at ${width} px`).toBeLessThan(dullest - 60);
      }
    }
  }
});

test.describe('the keyboard never leaves a horse under a bar', () => {
  for (const screen of [
    { width: 375, height: 664 },
    { width: 375, height: 664, text: 32 },
    { width: 667, height: 375 },
    { width: 1280, height: 650 },
  ]) {
    test(`going both ways, at ${screenName(screen)}, ${screen.height} high`, async ({ page }) => {
      await openRoster(page, screen, { count: 24 });
      const hidden: string[] = [];
      let horses = 0;
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let press = 0; press < 45; press += 1) {
          await page.keyboard.press(key);
          const found = await page.evaluate(() => {
            const focused = document.activeElement!;
            if (!focused.closest('.roster-frame')) return null;
            const box = focused.getBoundingClientRect();
            const rail = document.querySelector('.roster-pinned')!;
            const top = document.querySelector('.roster-pin-probe')!.getBoundingClientRect().bottom;
            const isHorse = !!focused.closest('.roster-bay');
            const isPinned = getComputedStyle(rail).position === 'sticky';
            const ceiling = isHorse && isPinned ? rail.getBoundingClientRect().bottom : top;
            const ribbon = [...document.querySelectorAll('[data-harness] > div')].at(-1)!;
            const floor = ribbon.getBoundingClientRect().top;
            const isTall = box.height > floor - ceiling;
            return {
              isHorse,
              name: focused.textContent!.slice(0, 30),
              over: Math.max(ceiling - box.top, box.bottom - floor),
              isTall,
            };
          });
          if (!found) continue;
          if (found.isHorse) horses += 1;
          if (!found.isTall && found.over > 0.5) {
            hidden.push(`${key} ${found.name}: ${found.over.toFixed(1)} px`);
          }
        }
      }
      expect(horses).toBeGreaterThan(40);
      expect(hidden).toEqual([]);
    });
  }

  test("the rail's own controls do not move the page, and neither do the board's", async ({
    page,
  }) => {
    await openRoster(page, { width: 1280, height: 800 }, { count: 60, link: '?refine=open' });
    await page.mouse.move(300, 500);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(700);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => scrollY);
    await page.getByRole('heading', { name: 'Refine', exact: true }).evaluate((title) => {
      (title as HTMLElement).focus({ preventScroll: true });
    });
    const moved: string[] = [];
    const noteMove = async () => {
      const at = await page.evaluate(() => ({
        by: scrollY,
        name: document.activeElement!.textContent!.slice(0, 30),
        isHere: !!document.activeElement!.closest('.roster-pinned, .refine-board'),
      }));
      if (at.isHere && at.by !== before) moved.push(`${at.name}: ${at.by - before} px`);
      return at.isHere;
    };
    for (let press = 0; press < 30; press += 1) {
      await page.keyboard.press('Tab');
      if (!(await noteMove())) break;
    }
    await page.getByRole('heading', { name: 'Refine', exact: true }).evaluate((title) => {
      (title as HTMLElement).focus({ preventScroll: true });
    });
    await page.evaluate((top) => window.scrollTo(0, top), before);
    // Refine, the search, the two modes, and the open barn at the very top.
    for (let press = 0; press < 5; press += 1) {
      await page.keyboard.press('Shift+Tab');
      expect(await noteMove()).toBe(true);
    }
    await expect(page.getByRole('tab', { name: 'View All' })).toBeFocused();
    expect(moved).toEqual([]);
  });
});

test.describe('beside the board the horses keep their room', () => {
  for (const [width, height, bays] of [
    [1024, 768, 3],
    [1280, 800, 3],
    [1600, 900, 4],
    [1920, 1080, 5],
  ]) {
    test(`${bays} bays as wide as before at ${width} px`, async ({ page }) => {
      await openRoster(page, { width, height });
      const bay = page.locator('.roster-portrait');
      const before = (await bay.first().boundingBox())!;
      await refine(page).click();
      await expect(board(page)).toBeVisible();

      const row = await bay.evaluateAll((all) => {
        const boxes = all.map((each) => each.getBoundingClientRect());
        return boxes
          .filter((box) => box.top === boxes[0].top)
          .map(({ width: w, right }) => [w, right]);
      });
      expect(row).toHaveLength(bays);
      for (const [wide] of row) expect(wide).toBeCloseTo(before.width, 0);
      // The widest leaf reaches over the post, never over the last horse.
      const leaves = await board(page).boundingBox();
      expect(leaves!.x).toBeGreaterThanOrEqual(row[row.length - 1][1] - 0.5);
    });
  }

  test('it covers no column of the Ledger', async ({ page }) => {
    await openRoster(page, { width: 1280, height: 800 }, { link: '?mode=ledger&refine=open' });
    const scroll = page.getByRole('region', { name: 'Horse ledger' });
    await scroll.evaluate((box) => {
      box.scrollLeft = box.scrollWidth;
    });
    const ledger = (await scroll.boundingBox())!;
    expect(ledger.x + ledger.width).toBeLessThanOrEqual((await board(page).boundingBox())!.x + 0.5);
  });

  test('it hangs between the rail and the ribbon while 300 horses go by', async ({ page }) => {
    await openRoster(page, { width: 1280, height: 800 }, { count: 300 });
    await refine(page).click();
    await page.mouse.move(300, 500);
    await page.mouse.wheel(0, 6000);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(3000);
    const at = await page.evaluate(() => {
      const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
      const nav = 76;
      return {
        gap: box('.refine-board').top - box('.roster-pinned').bottom,
        foot: innerHeight - nav - box('.refine-board').bottom,
      };
    });
    expect(Math.abs(at.gap)).toBeLessThanOrEqual(1.5);
    expect(at.foot).toBeGreaterThanOrEqual(-1);
  });
});

test.describe('it gives the roster back where it was, with 300 horses', () => {
  for (const screen of [
    { width: 375, height: 667 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    test(`closed without a change, at ${screenName(screen)}`, async ({ page }) => {
      await openRoster(page, screen, { count: 300 });
      await page.mouse.move(150, 400);
      await page.mouse.wheel(0, 5000);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(2500);
      await page.waitForTimeout(300);
      const before = await page.evaluate(() => scrollY);
      const isPhone = screen.width < 1024;

      for (const close of isPhone ? ['Cancel', 'Back', 'back'] : ['Close', 'back']) {
        await refine(page).click();
        await expect(page.getByRole('heading', { name: 'Refine', exact: true })).toBeFocused();
        if (isPhone) {
          await board(page).getByText('Under 3', { exact: true }).click();
          await page.mouse.move(150, 90);
          await page.mouse.wheel(0, 900); // over the view's own top: the page must not move
        }
        if (close === 'back') await page.goBack();
        else await board(page).getByRole('button', { name: close }).click();
        await expect(board(page)).toBeHidden();
        await expect(refine(page)).toBeFocused();
        await expect(page.locator('.roster-portrait')).toHaveCount(300);
        expect(await page.evaluate(() => scrollY), close).toBe(before);
      }
    });
  }
});

// So short a screen that neither the rail nor the board is pinned: the control
// that gets focus back is far above, and the page must not go there.
test('closed with Escape on a short screen, the page stays where it is', async ({ page }) => {
  await openRoster(page, { width: 1280, height: 400 }, { count: 60, link: '?refine=open' });
  await page.getByRole('heading', { name: 'Refine', exact: true }).focus();
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1200);
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => scrollY);
  await page.keyboard.press('Escape');
  await expect(board(page)).toBeHidden();
  await expect(refine(page)).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test.describe('on the page around it', () => {
  test('a long line of what is on wraps, and nothing scrolls sideways', async ({ page }) => {
    const link =
      '?barn=stallions&breed=Arabian&age=3to20&health=status%3AVery%20Good&temperament=Spirited';
    for (const screen of screens) {
      await openRoster(page, screen, { count: 60, link });
      const line = page.locator('.roster-utility__narrowed');
      await expect(line).toHaveText(
        /^Stallions · Arabian · 3 to 20 · Health: Very Good · Spirited: \d of 15$/
      );
      const over = await page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth - clientWidth;
      });
      expect.soft(over, screenName(screen)).toBeLessThanOrEqual(0);
    }
  });

  test('the phone view covers a short page, its foot included', async ({ page }) => {
    await openRoster(page, { width: 375, height: 667 }, { count: 2 });
    await page.mouse.wheel(0, 5000);
    await refine(page).click();
    await expect(board(page)).toBeVisible();
    await expect(page.getByRole('link', { name: "The page's foot" })).toBeHidden();
  });

  test('says why nothing matches, on both sizes', async ({ page }, testInfo) => {
    for (const width of [375, 1280]) {
      await openRoster(
        page,
        { width, height: 800 },
        { link: `?barn=mares&breed=Shire&health=needsCare${width > 1000 ? '&refine=open' : ''}` }
      );
      await expect(page.getByText('You have 6 mares:')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`no-match-${width}.png`) });
      await page.getByRole('button', { name: 'Remove Shire' }).click();
      await expect(page.locator('.roster-portrait').first()).toBeVisible();
    }
  });
});

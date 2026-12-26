/**
 * After a hire that began on a horse's page there is a way back to that horse
 * (Equoria-hxt2t; owner ruling 2026-12-25, chat-1225-back-to-horse: "I should have the option
 * to return to the horses page"). An option: the game never moves her by itself.
 *
 * Real hires with the keyboard, from the horse's page and back, for a groom, a rider and a
 * trainer. Only a browser can say what matters here: where the keyboard's place is after the
 * pressed button has gone (Equoria-k47sw), what Back and a reload do, and that the words fit
 * on a small screen and at twice the text size.
 *
 * The player, the hires, the assignments and the pages are real. No player route makes a
 * horse with a chosen name and age, so the horses come from fixtures/ownedHorses.ts, before
 * any page has read this player's horse list.
 */

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { seedOwnedHorses, type SeededHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

type Stable = { player: SeededPlayerSession; horses: SeededHorse[] };

// A stable of its own for each test, so that each starts with no staff.
const test = base.extend<{ stable: Stable }>({
  stable: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    try {
      const breeds = await player.request.get('/api/v1/breeds');
      expect(breeds.ok(), `GET /api/v1/breeds: ${await breeds.text()}`).toBe(true);
      const breedId = (await breeds.json()).data[0].id as number;
      const stamp = Date.now();
      const horses = await seedOwnedHorses(
        player,
        ['Comet', 'Juniper'].map((name) => ({
          breedId,
          name: `${name} ${stamp}`,
          sex: 'mare' as const,
          age: 5,
        }))
      );
      await use({ player, horses });
    } finally {
      await player.context.close();
    }
  },
  storageState: async ({ stable }, use) => {
    await use(stable.player.storageStatePath);
  },
});

async function openHorse(page: Page, horse: SeededHorse): Promise<Locator> {
  await page.goto(`/horses/${horse.id}`, { waitUntil: 'domcontentloaded' });
  const team = page.getByTestId('care-team');
  await expect(team).toBeVisible({ timeout: 20_000 });
  return team;
}

/** Press a control as a keyboard player does. */
async function pressEnter(control: Locator): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press('Enter');
}

/** The keyboard's place is on something, not lost to the page. */
async function expectPlaceKept(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'none'))
    .not.toMatch(/^(BODY|none)$/);
}

const backLink = (page: Page, horse: SeededHorse) =>
  page.getByRole('link', { name: `Back to ${horse.name}` });

/** Words that run past the box, button or screen they stand in: in one part, or the page. */
async function wordsOutsideTheirBox(page: Page, part?: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (!selector && root.scrollWidth > root.clientWidth) {
      const wide = [...document.querySelectorAll('main *')]
        .filter((el) => el.getBoundingClientRect().right > root.clientWidth + 1)
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
      problems.push(`page is ${root.scrollWidth}px wide: ${wide.at(-1) ?? 'outside main'}`);
    }
    const scope = selector
      ? document.querySelector(selector)!
      : (document.querySelector('dialog[open]') ?? document.querySelector('main')!);
    const walker = document.createTreeWalker(scope);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (text.nodeName !== '#text') continue;
      const words = text.textContent?.trim();
      const parent = text.parentElement!;
      if (!words || !parent.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      if (box.width <= 1) continue;
      let hidden = false;
      const boxes: Element[] = [];
      for (let el: Element | null = parent; el && el !== scope; el = el.parentElement) {
        const style = getComputedStyle(el);
        const own = el.getBoundingClientRect();
        // Words for screen readers only.
        if (own.width <= 1 || own.height <= 1) hidden = true;
        if (el.matches('button, a') || parseFloat(style.borderLeftWidth) > 0) boxes.push(el);
      }
      if (hidden) continue;
      for (const el of boxes) {
        const own = el.getBoundingClientRect();
        if (box.right > own.right + 1 || box.left < own.left - 1) {
          problems.push(`"${words}" runs past its ${el.tagName.toLowerCase()} ${el.className}`);
          break;
        }
        if (el.tagName === 'BUTTON' && (box.bottom > own.bottom + 1 || box.top < own.top - 1)) {
          problems.push(`"${words}" is taller than its button`);
          break;
        }
      }
    }
    return problems;
  }, part);
}

const screens = [
  { width: 1366, height: 768, text: 16 },
  { width: 390, height: 844, text: 16 },
  { width: 320, height: 640, text: 16 },
  { width: 320, height: 640, text: 32 },
];

/** Look at the page as it stands on every screen, then put the first one back. */
async function expectWordsFit(page: Page, part?: string): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const show = async (screen: (typeof screens)[number]) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text } });
  };
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const screen of screens) {
    await show(screen);
    await expect
      .poll(() => wordsOutsideTheirBox(page, part), {
        message: `${screen.width}px wide, ${screen.text}px text`,
      })
      .toEqual([]);
  }
  await show(screens[0]);
  await session.detach();
}

test.describe('Back to the horse after a hire (Equoria-hxt2t)', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test('a groom: hired and given the horse by keyboard, named on its page on arrival', async ({
    page,
    stable,
  }) => {
    const [comet] = stable.horses;
    const team = await openHorse(page, comet);
    await pressEnter(team.getByRole('link', { name: 'Assign Groom' }));
    await expect(page).toHaveURL(`/grooms?horseId=${comet.id}`);

    await pressEnter(page.getByTestId('hire-tab'));
    const list = page.getByTestId('groom-list');
    const hire = list.getByRole('button', { name: /^Hire .+/ }).first();
    await expect(hire).toBeEnabled({ timeout: 20_000 });
    await expectWordsFit(page);
    await pressEnter(hire);

    // Her first groom: the window to give them this horse opens by itself.
    const assignWindow = page.getByTestId('assign-groom-modal');
    await expect(assignWindow).toBeVisible();
    await expect(page).toHaveURL(`/grooms?horseId=${comet.id}`);
    await expectPlaceKept(page);
    await page.keyboard.press('Escape');
    await expect(assignWindow).toHaveCount(0);
    await expectPlaceKept(page);
    const slip = page.getByTestId('staff-joined-slip');
    await expect(slip).toContainText('Joined your grooms.');
    const groomName = (await slip.locator('.returning-staff__joined-name').innerText()).trim();
    await expect(backLink(page, comet)).toBeVisible();
    await expectWordsFit(page);

    // A reload forgets the news and remembers the horse: the window asks again.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(assignWindow).toBeVisible({ timeout: 20_000 });
    await expect(slip).toHaveCount(0);
    const choice = assignWindow.getByRole('radio', { name: new RegExp(groomName) });
    await choice.focus();
    await page.keyboard.press('Space');
    await pressEnter(assignWindow.getByRole('button', { name: 'Assign groom' }));
    await expect(assignWindow).toHaveCount(0);
    await expect(page.getByText(`${groomName} now looks after ${comet.name}.`)).toBeVisible();
    await expect(page).toHaveURL(`/grooms?horseId=${comet.id}`);
    await expectPlaceKept(page);
    // The news only: the cards under it are MyGroomsDashboard's, too wide at double text.
    await expectWordsFit(page, '.staff-news--strip');

    await pressEnter(backLink(page, comet));
    await expect(page).toHaveURL(`/horses/${comet.id}`);
    // The horse's page was read before the hire: it must not still say nobody.
    await expect(team.getByTestId('care-team-groom')).toContainText(groomName);

    // The browser's own Back: the horse has a groom now, so nothing is asked again.
    await page.goBack();
    await expect(page).toHaveURL(`/grooms?horseId=${comet.id}`);
    await expect(page.getByText(groomName).first()).toBeVisible();
    await expect(assignWindow).toHaveCount(0);
  });

  test('a rider: from the horse to the riders for hire, and back', async ({ page, stable }) => {
    const [comet] = stable.horses;
    const team = await openHorse(page, comet);
    await pressEnter(team.getByRole('button', { name: 'Assign Rider' }));
    await pressEnter(
      page.getByTestId('rider-picker-modal').getByRole('link', { name: 'Browse Rider Marketplace' })
    );
    await expect(page).toHaveURL(`/riders?horseId=${comet.id}`);

    const hire = page.getByRole('button', { name: /^Hire .+/ }).first();
    await expect(hire).toBeEnabled({ timeout: 20_000 });
    await expectWordsFit(page);
    await pressEnter(hire);

    const slip = page.getByTestId('staff-joined-slip');
    await expect(slip).toContainText('Joined your riders.');
    await expect(page).toHaveURL(`/riders?horseId=${comet.id}`);
    await expectPlaceKept(page);
    await expectWordsFit(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: /^Hire .+/ }).first()).toBeVisible();
    await expect(slip).toHaveCount(0);

    // Give them the horse from Manage Riders: hers comes first, and the card says so.
    await pressEnter(page.getByTestId('manage-tab'));
    const assign = page.locator('[data-testid^="assign-button-"]').first();
    await pressEnter(assign);
    const picker = page.getByTestId('horse-picker-modal');
    const first = picker.getByRole('button').first();
    await expect(first).toContainText(comet.name);
    await expectWordsFit(page);
    await pressEnter(first);
    await expect(picker).toHaveCount(0);
    await expect(page.getByText(`Now rides ${comet.name}.`)).toBeVisible();
    await expectPlaceKept(page);
    await expectWordsFit(page);

    await pressEnter(backLink(page, comet));
    await expect(page).toHaveURL(`/horses/${comet.id}`);
    await expect(team.getByTestId('care-team-rider')).not.toContainText('No rider assigned');
  });

  test('a trainer: from the list, from their own page and from My Trainers', async ({
    page,
    stable,
  }) => {
    const [comet, juniper] = stable.horses;
    const team = await openHorse(page, comet);
    await pressEnter(team.getByRole('link', { name: 'Assign Trainer' }));
    await expect(page).toHaveURL(`/trainers?horseId=${comet.id}`);

    const hires = page.locator('[data-testid^="hire-button-"]');
    await expect(hires.first()).toBeEnabled({ timeout: 20_000 });
    await expectWordsFit(page);
    // Nobody trains her yet. The line that will say who does is there already, empty: a
    // screen reader hears only what arrives in a line that was there before.
    const presentTrainer = page.locator('.returning-staff__present-trainer');
    await expect(presentTrainer).toHaveText('');
    await expect(presentTrainer).not.toHaveCSS('display', 'none');
    await pressEnter(hires.first());
    const slip = page.getByTestId('staff-joined-slip');
    await expect(slip).toContainText(`Joined your trainers and now trains ${comet.name}.`);
    await expect(page).toHaveURL(`/trainers?horseId=${comet.id}`);
    await expectPlaceKept(page);
    // Just hired: who trains her, not that they are on the way out.
    const trainerName = (await slip.locator('.returning-staff__joined-name').innerText()).trim();
    await expect(presentTrainer).toHaveText(`${comet.name} is now with ${trainerName}.`);
    await expect(page.getByText('will be replaced')).toHaveCount(0);
    await expectWordsFit(page);
    await pressEnter(backLink(page, comet));
    await expect(team.getByTestId('care-team-trainer')).toContainText(trainerName);
    // Choosing a trainer again for a horse that has one: whom a hire would replace.
    await page.goBack();
    await expect(presentTrainer).toHaveText(
      `${comet.name}: now with ${trainerName}, who will be replaced`
    );
    await expectWordsFit(page);

    // Another trainer's own page, for the other horse.
    await page.goto(`/trainers?horseId=${juniper.id}`, { waitUntil: 'domcontentloaded' });
    await pressEnter(page.locator('[data-testid^="trainer-link-"]').first());
    await expect(page).toHaveURL(new RegExp(`/trainers/offers/.+horseId=${juniper.id}$`));
    await pressEnter(page.getByTestId('assign-trainer-button'));
    const confirm = page.getByTestId('confirm-assign-button');
    await expect(confirm).toBeEnabled();
    await expectWordsFit(page);
    await pressEnter(confirm);
    const news = page.getByText(`now trains ${juniper.name}.`);
    await expect(news).toBeFocused();
    await expectWordsFit(page);
    await expect(backLink(page, juniper)).toBeVisible();

    // My Trainers: the first trainer takes the second horse too.
    await page.goto(`/trainers?horseId=${juniper.id}`, { waitUntil: 'domcontentloaded' });
    await pressEnter(page.getByTestId('manage-tab'));
    const card = page.locator('[data-testid^="trainer-card-"]').filter({ hasText: trainerName });
    const assign = card.locator('[data-testid^="assign-button-"]');
    await pressEnter(assign);
    const picker = page.getByTestId('horse-picker-modal');
    await expect(picker).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(assign).toBeFocused();
    await pressEnter(assign);
    await expectWordsFit(page);
    await pressEnter(picker.getByRole('button', { name: new RegExp(juniper.name) }));
    await expect(card.getByText(`Now trains ${juniper.name}.`)).toBeVisible();
    await expectPlaceKept(page);
    await expectWordsFit(page);
    await pressEnter(backLink(page, juniper));
    await expect(page).toHaveURL(`/horses/${juniper.id}`);
  });
});

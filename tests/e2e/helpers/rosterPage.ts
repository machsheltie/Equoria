/**
 * The Horse Roster's pieces on a test page in a real browser, for
 * roster-ledger.spec.ts, roster-refine.spec.ts and stable-list.spec.ts. They are on no live page yet
 * (Equoria-1sx3d.9 puts them on /stable), so this opens the public sign-in page
 * and mounts the real ones beside it with rosterHarness.tsx from the roster's
 * __tests__ folder.
 */
import type { Page } from '@playwright/test';

const statNames = [
  ...['precision', 'strength', 'speed', 'agility', 'intelligence'],
  ...['stamina', 'balance', 'flexibility', 'obedience', 'focus'],
];

export function makeStable(count: number, { gaps = false } = {}) {
  const today = new Date().toISOString();
  const horses = Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    // With gaps: every third horse has no training answer, every fourth no facts
    // for the far columns, and every fifth is in Bad health.
    const inBadHealth = gaps && id % 5 === 0;
    const noFacts = gaps && id % 4 === 0;
    return {
      id,
      name: `Horse ${id}`,
      breed: noFacts ? undefined : { id: 3, name: 'American Saddlebred' },
      ageYears: 7,
      sex: 'Mare',
      displayedHealth: inBadHealth ? 'Bad' : 'Good',
      feedHealth: inBadHealth ? 'Bad' : 'Good',
      lastFedDate: today,
      lastShod: today,
      lastGroomed: today,
      lastVettedDate: today,
      breedingState: 'breedable',
      temperament: noFacts ? undefined : 'Spirited',
      phenotype: noFacts ? undefined : { colorName: 'Blood Bay', shade: 'standard' },
      totalEarnings: noFacts ? undefined : id * 100,
      ...Object.fromEntries(statNames.map((stat) => [stat, id % 90])),
    };
  });
  const trainable = Object.fromEntries(
    horses
      .filter(({ id }) => !gaps || id % 3 !== 0)
      .map(({ id }) => [id, { age: 7, canTrain: true }])
  );
  return { horses, trainable };
}

export interface Screen {
  width: number;
  height: number;
  /** The player's text size in the browser, in px; 16 is normal. */
  text?: number;
}

export const screenName = ({ width, text = 16 }: Screen) => `${width} px, ${text} px text`;

/**
 * The browser's own text size, so that rem and em both follow it, as for a
 * player. Only Chromium can be told; elsewhere the page's own size is set.
 */
export async function setTextSize(page: Page, px: number) {
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: px, fixed: 13 } });
    return;
  }
  await page.addInitScript((size) => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = `${size}px`;
    });
  }, px);
}

/** Opens the harness and calls one of its mounting functions with `stable`. */
export async function openRosterHarness(
  page: Page,
  screen: Screen,
  mount: 'mountRosterLedger' | 'mountRefineRoster' | 'mountStableList',
  stable: object,
  link = ''
) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.goto(`/login${link}`);
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable-roster/__tests__/rosterHarness.tsx').then((harness) =>
      harness.${mount}(${JSON.stringify(stable)}))`
  );
  // The page's room for the bars, as inside the game (navigation.css).
  await page.evaluate(() => document.querySelector('[data-harness]')!.classList.add('app-shell'));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

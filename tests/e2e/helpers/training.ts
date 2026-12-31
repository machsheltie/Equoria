import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Find a horse on the Training Grounds by name and open it, as a player does; answers with its
 * side of the page (Equoria-dcpyc.12; Q-DESK-1215 A). Old contract: its card's Train button
 * opened a popup.
 *
 * Shared by core-game-flows.spec.ts (AC4) and training-flow.spec.ts.
 */
export async function openHorseToTrain(page: Page, horseName: string): Promise<Locator> {
  await page.goto('/training', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="training-page"]')).toBeVisible({ timeout: 20000 });
  await page.getByRole('searchbox', { name: 'Find a horse by name' }).fill(horseName);
  const row = listedHorse(page, horseName);
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.click();
  const sheet = page.getByRole('article', { name: 'Selected horse' });
  await expect(sheet.getByRole('heading', { level: 2, name: horseName })).toBeVisible({
    timeout: 15000,
  });
  return sheet;
}

const listedHorse = (page: Page, horseName: string) =>
  page.getByRole('list', { name: 'Horses' }).getByRole('button', { name: horseName });

/** The Train button of one discipline, with the trainer's fee on it. */
export const trainButton = (sheet: Locator, horseName: string, discipline: string) =>
  sheet.getByRole('button', {
    name: new RegExp(`^Train ${horseName} in ${discipline} for [\\d,]+ EQ$`),
  });

/**
 * Train the open horse and assert the result shows on the page itself (owner ruling q173,
 * 2026-10-28: no popups, no log).
 *
 * The 8gwtm guard: the next-eligible date is real, never 'Invalid Date' or the 'Date
 * unavailable' fallback, in the real train response and on the horse's row under Trained.
 * Old contract: the session popup closed and the row moved to On Cooldown.
 */
export async function trainAndAssertInPlace(
  page: Page,
  sheet: Locator,
  horseName: string
): Promise<void> {
  const button = trainButton(sheet, horseName, 'Dressage');
  await expect(button).toBeEnabled({ timeout: 10000 });
  // A button that has only just come takes no press (Equoria-dcpyc.12, useSettledPress).
  await page.waitForTimeout(600);

  const trainResp = page.waitForResponse(
    (r) => r.url().includes('/api/v1/training/train') && r.request().method() === 'POST',
    { timeout: 20000 }
  );
  await button.click();
  const resp = await trainResp;
  expect(resp.status(), 'POST /api/v1/training/train must succeed').toBe(200);
  const body = await resp.json();
  const data = body?.data ?? body;
  const next = String(data?.nextEligibleDate ?? data?.nextEligible ?? '');

  expect(next, 'the next-eligible date must not be empty').not.toBe('');
  const parsed = new Date(next);
  expect(Number.isNaN(parsed.getTime()), `next-eligible "${next}" must be a real date`).toBe(false);
  const nowMs = Date.now();
  expect(parsed.getTime()).toBeGreaterThan(nowMs - 2 * 864e5);
  expect(parsed.getTime()).toBeLessThan(nowMs + 30 * 864e5);

  // The page says what the session made of the horse, and offers no second one.
  await expect(page.getByText(new RegExp(`^${horseName} · Dressage · \\d+ → \\d+$`))).toBeVisible({
    timeout: 15000,
  });
  await expect(sheet.getByRole('button', { name: /^Train / })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/training results|training complete/i)).toHaveCount(0);

  // It has moved to Trained, with its next date.
  await page.getByRole('button', { name: /^Trained \d+$/ }).click();
  // Trained just now, it is ready a week from today: the row carries the date, on the game's
  // Eastern clock, so it cannot read as today (Equoria-dcpyc.12). The one exception is the
  // hour a year when a week of hours ends six days on, as the clocks go back.
  const eastern = (at: number | Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...options }).format(at);
  const dayOf = (at: number | Date) =>
    Date.parse(`${eastern(at, { year: 'numeric', month: 'numeric', day: 'numeric' })} UTC`);
  const isDated = (dayOf(parsed) - dayOf(nowMs)) / 864e5 >= 7;
  const date = isDated ? `, ${eastern(parsed, { month: 'short', day: 'numeric' })}` : '';
  await expect(listedHorse(page, horseName)).toContainText(
    new RegExp(
      `Ready ${eastern(parsed, { weekday: 'short' })}${date} · \\d{1,2}(:\\d\\d)?\\s(am|pm)\\sET`
    ),
    { timeout: 15000 }
  );
}

/** Throwaway (Equoria-dcpyc.12, review 5): a double tap on a horse's row on a phone. */
import { test, expect, type Page, type Route } from '@playwright/test';
import { horsePageApp, usualAnswers } from './helpers/horsePageApp';

const names = ['Barrel Racing', 'Cutting', 'Dressage', 'Endurance', 'Eventing', 'Hunter', 'Polo'];
const status = { reason: null, reasonKind: null, nextEligibleAt: null };
const horseOf = (id: number) => ({
  id,
  name: `Bold Heritage ${id}`,
  breed: 'Arabian',
  ageYears: 5,
  imageUrl: null,
});
const ids = [1, 2, 3, 4, 5, 6];

async function serve(page: Page, waitMs: number) {
  const sent: string[] = [];
  const later = (data: object) => async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    await route.fulfill({ json: { success: true, data } });
  };
  const sheets = Object.fromEntries(
    ids.map((id) => [
      `/training-grounds/${id}`,
      later({
        ...status,
        horse: horseOf(id),
        group: 'ready',
        trainer: { name: 'Owen Hale' },
        gain: 5,
        care: { fedToday: true, shodThisWeek: true, hasTack: true },
        shows: [],
        disciplines: names.map((name) => ({ name, standing: 15, level: 1 })),
      }),
    ])
  );
  await horsePageApp(
    page,
    {
      ...usualAnswers(),
      '/training-grounds': {
        counts: { ready: 6, trained: 0, noTrainer: 0, ineligible: 0 },
        total: 6,
        page: 1,
        totalPages: 1,
        horses: ids.map((id) => ({ ...horseOf(id), ...status, entered: [] })),
      },
      ...sheets,
      '/trainers/assignments': later(
        ids.map((id) => ({ id, horseId: id, isActive: true, trainerSessionRate: 400 }))
      ),
      'POST /training/train': async (route: Route) => {
        sent.push(route.request().postData() ?? '');
        await route.fulfill({ json: { success: true, message: 'server words' } });
      },
    },
    'today'
  );
  return sent;
}

const buttons = (page: Page) => page.getByRole('button', { name: /^Train Bold Heritage/ });
const boxes = async (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) =>
    all.map((one) => {
      const { left, right, top, bottom } = one.getBoundingClientRect();
      return { left, right, top, bottom };
    })
  );

for (const waitMs of [30, 80]) {
  for (const gapMs of [200, 280]) {
    test(`answers in ${waitMs} ms, taps ${gapMs} ms apart`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const sent = await serve(page, waitMs);
      await page.addInitScript(() => {
        const heard: string[] = [];
        Object.assign(window, { heard });
        window.addEventListener(
          'click',
          (event) => {
            const on = (event.target as Element).closest('button, a');
            const { pointerType } = event as PointerEvent;
            heard.push(`${pointerType} detail ${event.detail} on ${on?.className}`);
          },
          true
        );
      });
      await page.goto('/training?horseId=2');
      await expect(buttons(page).first()).toBeEnabled();
      const trains = await boxes(page, '.tg-train');
      await page.goto('/training');
      await expect(page.getByRole('button', { name: /^Bold Heritage 6/ })).toBeVisible();
      const rows = await boxes(page, '.tg-line');
      const spots = trains.flatMap((train) =>
        rows.flatMap((row) => {
          const top = Math.max(train.top, row.top);
          const bottom = Math.min(train.bottom, row.bottom, 740);
          return bottom - top > 12
            ? [{ x: (train.left + train.right) / 2, y: (top + bottom) / 2 }]
            : [];
        })
      );
      console.log('spots on both a row and a Train button:', JSON.stringify(spots));
      expect(spots.length).toBeGreaterThan(0);
      await page.touchscreen.tap(spots[0].x, spots[0].y);
      await page.waitForTimeout(gapMs);
      await page.touchscreen.tap(spots[0].x, spots[0].y);
      await page.waitForTimeout(1500);
      const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
      console.log('clicks:', JSON.stringify(heard), 'sessions sent:', JSON.stringify(sent));
      expect(sent).toEqual([]);
    });
  }
}

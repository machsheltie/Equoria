
// ── DIAG (throwaway): what moves the page after a player has scrolled ──
for (const mode of ['as it is', 'no scroll kept by history'] as const) {
  for (const screen of tourScreens.filter(({ width }) => width < 731)) {
    for (const how of ['script', 'wheel'] as const) {
      test(`DIAG ${screen.height} ${how} ${mode}`, async ({ page, browserName }) => {
        await page.addInitScript((isManual) => {
          const log: string[] = [];
          const start = performance.now();
          const say = (what: string) =>
            log.push(`${Math.round(performance.now() - start)}:${what}@${Math.round(scrollY)}`);
          Object.assign(window, { say, log });
          addEventListener('scroll', () => say('scroll'), { passive: true, capture: true });
          addEventListener('popstate', () => say('POP'), { capture: true });
          for (const op of ['pushState', 'go'] as const) {
            const own = History.prototype[op] as (...all: unknown[]) => void;
            History.prototype[op] = function (this: History, ...all: unknown[]) {
              if (op === 'pushState' && isManual) this.scrollRestoration = 'manual';
              say(op === 'go' ? `GO${all[0]}` : 'PUSH');
              own.apply(this, all);
            } as never;
          }
        }, mode !== 'as it is');
        await serveGrounds(page, screen, onTour());
        await page.goto('/training');
        await expect(page.getByRole('button', { name: /^Elegant Beauty/ })).toBeVisible();
        await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
        await page.mouse.move(195, 400);
        const read = async (when: string) => {
          const at = await page.evaluate(() => {
            const w = window as unknown as { log: string[] };
            const said = w.log.splice(0).join(' ');
            const most = document.documentElement.scrollHeight - innerHeight;
            const row = document
              .querySelector('[data-onboarding-target]')
              ?.getBoundingClientRect();
            return `${Math.round(scrollY)}/${most} row ${Math.round(row?.top ?? -1)}-${Math.round(row?.bottom ?? -1)} ring ${document.querySelectorAll('[style*="onboarding-ring-pulse"]').length} entry ${'equoriaDialogEntry' in (history.state ?? {})} | ${said}`;
          });
          console.log(`DIAG ${browserName} ${screen.height} ${how} ${mode} | ${when}: ${at}`);
        };
        await read('arrived');
        for (const to of [9999, -9999, 9999, -9999]) {
          if (how === 'script') await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), to);
          else await page.mouse.wheel(0, to);
          await places(page);
          await read(`${to} two frames`);
          await page.waitForTimeout(900);
          await read(`${to} settled`);
        }
      });
    }
  }
}

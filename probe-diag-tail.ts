
test('DIAG where the page stands after a scroll to its end and back', async ({ page }) => {
  await serveGrounds(page, { width: 390, height: 844 }, onTour());
  await page.goto('/training');
  await expect(page.getByRole('button', { name: /^Elegant Beauty/ })).toBeVisible();
  await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    addEventListener('scroll', () => seen.push(Math.round(scrollY)), { passive: true });
  });
  const read = async (when: string) =>
    console.log(
      `DIAG ${when}: ` +
        (await page.evaluate(() => {
          const whole = document.documentElement;
          const card = document.querySelector('.tour-card')!.getBoundingClientRect();
          return `scrollY ${scrollY} of ${whole.scrollHeight - innerHeight}, smooth ${getComputedStyle(whole).scrollBehavior}/${getComputedStyle(document.body).scrollBehavior}, card ${Math.round(card.top)}, scrolls ${(window as unknown as { seen: number[] }).seen.join(' ')}`;
        }))
    );
  for (const to of [9999, 0, 9999, 0]) {
    await page.evaluate((y) => window.scrollTo(0, y), to);
    await read(`at once after ${to}`);
    await places(page);
    await read(`two frames after ${to}`);
    await page.waitForTimeout(600);
    await read(`600 ms after ${to}`);
  }
});

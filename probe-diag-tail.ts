
test('DIAG what is on top where the tour card and the top bar meet', async ({ page }) => {
  await openGrounds(page, { width: 390, height: 844 }, onTour());
  await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
  for (const end of [false, true]) {
    await page.evaluate(
      (toEnd) => window.scrollTo(0, toEnd ? document.documentElement.scrollHeight : 0),
      end
    );
    await places(page);
    const seen = await page.evaluate(() => {
      const box = document.querySelector('.tour-card')!.getBoundingClientRect();
      const says = (e: Element | null) =>
        e
          ? `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}"`
          : 'nothing';
      const bar = [...document.querySelectorAll<HTMLElement>('header button, header a')].map((b) => {
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return `${says(b)} | on top: ${says(top)} | pressable ${!!top && b.contains(top)} | over the card ${r.bottom > box.top && r.top < box.bottom}`;
      });
      return `scrollY ${Math.round(scrollY)}, card ${Math.round(box.top)} to ${Math.round(box.bottom)}\n${bar.join('\n')}`;
    });
    console.log(`DIAG at the ${end ? 'end' : 'start'}: ${seen}`);
  }
});

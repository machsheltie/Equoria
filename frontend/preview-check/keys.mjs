// node keys.mjs <engine>: the mare list by keyboard in a real browser. Throwaway.
import * as playwright from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const engine = process.argv[2];
const out = path.join(import.meta.dirname, 'out', 'keys', engine);
mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:4790';
const browser = await playwright[engine].launch();
const lines = [];
const ways = {
  'arrows, shut list': ['ArrowDown', 'ArrowDown'],
  'arrows, then Enter': ['ArrowDown', 'ArrowDown', 'Enter'],
  'one arrow, Enter': ['ArrowDown', 'Enter'],
  letter: ['r'],
  'Space opens, arrows, Enter': ['Space', 'ArrowDown', 'ArrowDown', 'Enter'],
  'look at Wren, Space opens, arrow, Enter': ['ArrowDown', 'Space', 'ArrowDown', 'Enter'],
  'look at Wren, Alt+Down opens, arrow, Enter': [
    'ArrowDown',
    'Alt+ArrowDown',
    'ArrowDown',
    'Enter',
  ],
  'look at Wren, Space opens, Escape': ['ArrowDown', 'Space', 'Escape'],
};
for (const kind of ['public', 'private', 'own'])
  for (const [way, keys] of Object.entries(ways)) {
    if (kind !== 'public' && way !== 'arrows, then Enter') continue;
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await context.addCookies([{ name: 'build', value: 'horse-new', url: base }]);
    const page = await context.newPage();
    const sent = [];
    page.on(
      'request',
      (r) => r.method() !== 'GET' && sent.push(`${new URL(r.url()).pathname} ${r.postData()}`)
    );
    const line = { kind, way, steps: [] };
    try {
      await page.goto(`${base}/?kind=${kind}`);
      await page
        .getByRole('button', { name: /^Breed to/ })
        .first()
        .click();
      const list = page.getByLabel('Choose one of your mares');
      await list.waitFor();
      await list.evaluate((e) => {
        window.seen = [];
        const open = () => {
          try {
            return e.matches(':open');
          } catch {
            return 'unknown';
          }
        };
        for (const type of ['keydown', 'input', 'change'])
          e.addEventListener(
            type,
            (ev) => window.seen.push(`${type} ${ev.key ?? ''} value=${e.value} open=${open()}`),
            true
          );
      });
      await list.focus();
      for (const key of keys) {
        await page.keyboard.press(key);
        await page.waitForTimeout(300);
        line.steps.push({
          key,
          sent: sent.length,
          value: await list.inputValue({ timeout: 300 }).catch(() => 'gone'),
          said: await page.getByRole('status').allInnerTexts(),
          events: await page.evaluate(() => window.seen.splice(0)),
        });
      }
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `${kind}-${way.replace(/\W+/g, '-')}.png`) });
    } catch (error) {
      line.failed = error.message.slice(0, 300);
    }
    line.sent = sent;
    lines.push(line);
    await context.close();
  }
await browser.close();
writeFileSync(path.join(out, 'report.json'), JSON.stringify(lines, null, 1));

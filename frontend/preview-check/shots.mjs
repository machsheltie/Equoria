// node shots.mjs <engine> <old|new>: pictures of the real parts, and what only a browser can say.
import * as playwright from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [, , engine, side] = process.argv;
const out = path.join(import.meta.dirname, 'out', side, engine);
mkdirSync(out, { recursive: true });
const browser = await playwright[engine].launch();
const base = 'http://127.0.0.1:4790';
const report = [];
const button = (p, name) => p.getByRole('button', { name }).first();
const holds = (p) =>
  p.evaluate(
    () =>
      `${document.activeElement?.tagName} "${(document.activeElement?.textContent ?? '').trim().slice(0, 40)}"`
  );
async function scene(name, size, cookies, steps, query = '') {
  const { width, height, big, phone } = size;
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    hasTouch: !!phone,
  });
  await context.addCookies(
    Object.entries({ build: `catalog-${side}`, ...cookies }).map(([k, value]) => ({
      name: k,
      value: String(value),
      url: base,
    }))
  );
  const page = await context.newPage();
  const problems = [];
  const posts = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/status of (4|5)/.test(m.text()) &&
      problems.push(m.text().slice(0, 200))
  );
  page.on(
    'request',
    (r) =>
      r.method() !== 'GET' &&
      posts.push(
        `${r.method()} ${new URL(r.url()).pathname.replace('/api/v1', '')} ${r.postData() ?? ''}`
      )
  );
  const line = { scene: `${size.name}-${name}`, notes: [] };
  try {
    if (big)
      await page.addInitScript(() =>
        addEventListener(
          'DOMContentLoaded',
          () => (document.documentElement.style.fontSize = '200%')
        )
      );
    await page.goto(`${base}/marketplace/horses${query}`);
    await page.locator('.catalog-row').first().waitFor({ timeout: 20000 });
    const say = async (what) => line.notes.push(`${what}: ${await holds(page)}`);
    const choose = async (horse) => {
      await page.locator('.catalog-row__horse', { hasText: horse }).click();
      await page.locator('.ring-panel__name', { hasText: horse }).waitFor();
    };
    await steps(page, { say, choose, phone, line });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(250);
  } catch (error) {
    line.failed = error.message.slice(0, 400);
  }
  line.wide = await page.evaluate(() => {
    const found = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth) found.push(`page ${root.scrollWidth} > ${innerWidth}`);
    for (const e of document.querySelectorAll(
      '.ring-panel, .ring-panel *, [role=dialog], [role=dialog] *'
    )) {
      const box = e.getBoundingClientRect();
      if (!box.width || e.closest('svg')) continue;
      const holder = (
        e.closest('[role=dialog]') ?? e.closest('.ring-panel')
      ).getBoundingClientRect();
      if (box.right > holder.right + 1 || box.left < holder.left - 1)
        found.push(`${e.tagName}.${e.className} sticks out`);
      if (
        getComputedStyle(e).overflowX !== 'visible' &&
        e.scrollWidth > e.clientWidth + 1 &&
        e.tagName !== 'INPUT'
      )
        found.push(`${e.tagName}.${e.className} cut ${e.scrollWidth} > ${e.clientWidth}`);
    }
    return [...new Set(found)].slice(0, 8);
  });
  line.brokenWords = await page.evaluate(() => {
    const broken = [];
    for (const e of document.querySelectorAll('.ring-panel__name, .ring-panel__seller')) {
      const walker = document.createTreeWalker(e, 4 /* text only */);
      while (walker.nextNode())
        for (const { 0: word, index } of walker.currentNode.data.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(walker.currentNode, index);
          range.setEnd(walker.currentNode, index + word.length);
          const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
          if (new Set(tops).size > 1) broken.push(word);
        }
    }
    return broken;
  });
  if (posts.length) line.sent = posts;
  if (problems.length) line.problems = problems;
  report.push(line);
  await page.screenshot({ path: path.join(out, `${size.name}-${name}.png`), fullPage: false });
  const long = await page.evaluate(() => {
    const d = document.querySelector('[role=dialog]');
    if (!d) return false;
    const more = d.scrollHeight > d.clientHeight + 2;
    if (more) d.scrollTop = d.scrollHeight;
    return more;
  });
  if (long) await page.screenshot({ path: path.join(out, `${size.name}-${name}-end.png`) });
  await context.close();
}
const sizes = [
  { name: '1366', width: 1366, height: 900 },
  { name: '390', width: 390, height: 844, phone: true },
  { name: '320big', width: 320, height: 800, big: true, phone: true },
  { name: '1024', width: 1024, height: 768 },
];
const stop = 'Midnight Sovereign';
const beauty = 'Elegant Beauty';
const edit = async (p, horse) => {
  await button(p, 'My listings').click();
  await button(p, `Edit ${horse}`).click();
  await p.getByRole('dialog', { name: 'Edit listing' }).waitFor();
};
const all = [
  ['ring', {}, async (p, { choose }) => choose(beauty)],
  ['ring-long-seller', {}, async (p, { choose }) => choose('Ivory Lullaby')],
  ['ring-sale-and-stud', {}, async (p, { choose }) => choose(stop)],
  [
    'ring-pending-long-name',
    {},
    async (p, { choose }) => choose('Grandmoonlit'),
    '?find=Grandmoonlit',
  ],
  ['ring-own-stallion', {}, async (p, { choose }) => choose('Old Faithful')],
  [
    'price-changed',
    { mode: 'price' },
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, /^Buy for/).click();
      await p.getByText(/The price changed/).waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'price-changed-by-keyboard',
    { mode: 'price' },
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, /^Buy for/).focus();
      await p.keyboard.press('Enter');
      await p.keyboard.press('Enter');
      await p.getByText(/The price changed/).waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'already-yours',
    { mode: 'yours' },
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, /^Buy for/).click();
      await p.getByRole('alert').first().waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'sold',
    { mode: 'sold' },
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, /^Buy for/).dblclick();
      await p.getByRole('alert').first().waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'bought',
    {},
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, /^Buy for/).dblclick();
      await p.locator('.ring-panel').getByText('Your horse').waitFor();
      await p.waitForTimeout(100);
      await say('after the purchase the keyboard is on');
    },
  ],
  [
    'buying',
    { mode: 'slow' },
    async (p, { choose }) => {
      await choose(beauty);
      await button(p, /^Buy for/).click();
      await p.locator('.ring-panel__button[aria-busy=true]').waitFor();
    },
  ],
  ['poor', { money: 400 }, async (p, { choose }) => choose(stop)],
  [
    'mare-list',
    {},
    async (p, { choose }) => {
      await choose(stop);
      await button(p, /^Request/).click();
      await p.getByLabel('Choose one of your mares').waitFor();
    },
  ],
  [
    'mare-looked',
    {},
    async (p, { choose, say }) => {
      await choose(stop);
      await button(p, /^Request/).click();
      await p.getByLabel('Choose one of your mares').focus();
      await p.keyboard.press('ArrowDown');
      await p.getByText('Press Enter to choose').waitFor();
      await say('after one arrow the keyboard is on');
    },
  ],
  [
    'mare-refused',
    { mode: 'stud' },
    async (p, { choose, say }) => {
      await choose(stop);
      await button(p, /^Request/).click();
      await p.getByLabel('Choose one of your mares').focus();
      await p.getByLabel('Choose one of your mares').selectOption('11');
      await p.getByText(/changed\. Please look/).waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'mare-asked',
    {},
    async (p, { choose, say }) => {
      await choose(stop);
      await button(p, /^Request/).click();
      await p.getByLabel('Choose one of your mares').focus();
      await p.getByLabel('Choose one of your mares').selectOption('11');
      await p.getByText(/Your request for/).waitFor();
      await say('after the yes the keyboard is on');
    },
  ],
  [
    'star-refused',
    { mode: 'star' },
    async (p, { choose, say }) => {
      await choose(beauty);
      await button(p, 'Add to shortlist').click();
      await p.getByRole('alert').first().waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
  [
    'listings',
    {},
    async (p) => {
      await button(p, 'My listings').click();
      await p.locator('.sale-record').first().waitFor();
    },
  ],
  [
    'listings-none',
    { mode: 'none' },
    async (p) => {
      await button(p, 'My listings').click();
      await p.getByText('You have no active listings.').waitFor();
    },
  ],
  [
    'sales-book',
    {},
    async (p) => {
      await button(p, 'Sales book').click();
      await p.locator('.sale-record').first().waitFor();
    },
  ],
  [
    'sales-older',
    {},
    async (p, { say }) => {
      await button(p, 'Sales book').click();
      await button(p, 'Show older sales').click();
      await p.getByText('Midnight Storm').waitFor();
      await say('after older sales the keyboard is on');
    },
  ],
  ['edit', {}, async (p) => edit(p, stop)],
  [
    'edit-one-failed',
    { mode: 'edit' },
    async (p, { say }) => {
      await edit(p, stop);
      await p.getByLabel('Sale price EQ').fill('5200');
      await p.getByLabel('Stud fee EQ').fill('650');
      await p.getByLabel('Stud availability').selectOption('public');
      await button(p, 'Save changes').dblclick();
      await p.getByText(/The sale price is saved/).waitFor();
      await say('after the refusal the keyboard is on');
    },
  ],
];
const only = engine === 'chromium' ? sizes : sizes.slice(1, 2);
const work = [];
for (const size of only)
  for (const each of all)
    if (size.name !== '1024' || /^(ring|ring-sale-and-stud|mare-list)$/.test(each[0]))
      work.push([size, each]);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next; (next = work.shift()); )
      await scene(next[1][0], next[0], next[1][1], next[1][2], next[1][3]);
  })
);
report.sort((a, b) => a.scene.localeCompare(b.scene));
writeFileSync(path.join(out, 'report.txt'), report.map((l) => JSON.stringify(l)).join('\n'));
console.log(report.map((l) => JSON.stringify(l)).join('\n'));

await browser.close();

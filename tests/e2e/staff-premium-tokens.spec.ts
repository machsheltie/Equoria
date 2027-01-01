/**
 * Premium Tokens in the Steward's Office, in a real browser (Equoria-li9s4.2).
 *
 * Every state a person can meet is reached through the real screen and server, and at each one the
 * area must stay inside the screen with no words clipped or printed over each other: on a computer,
 * on a phone, and on the narrowest phone with its text at double size. Only a browser can see that.
 *
 * No player route makes an Owner, sends a month's membership tokens or (until the shop takes a
 * price) spends them, so those rows are written from this spec's own process into the test database
 * (the topBarPlayer.ts pattern).
 *
 * With E2E_SHOTS_DIR set, each state is also saved there as pictures.
 */

import { randomUUID } from 'crypto';
import path from 'path';
import { test, expect, type CDPSession, type Locator, type Page } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { safeAnswer } from './helpers/safeAnswer';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const names = { owner: 'Rowan_Steward', player: 'Moonrise', staff: 'Willow' };
const sizes = [
  { label: 'computer', width: 1366, height: 768, text: 16 },
  { label: 'phone', width: 390, height: 844, text: 16 },
  { label: 'narrow-double-text', width: 320, height: 700, text: 32 },
];

type Write = (_a: Record<string, unknown>) => Promise<unknown>;
type FixturePrisma = {
  user: { update: Write; deleteMany: Write };
  horse: { deleteMany: Write };
  staffActionLog: { deleteMany: Write };
  staffTrustedDevice: { create: Write };
  staffTicket: { create: Write; deleteMany: Write };
  loginSighting: { create: Write };
  $transaction: <T>(_work: (_tx: unknown) => Promise<T>) => Promise<T>;
};
type Wallet = {
  grantPremiumTokensTx: (_tx: unknown, _a: Record<string, unknown>) => Promise<unknown>;
  spendPremiumTokensTx: (_tx: unknown, _a: Record<string, unknown>) => Promise<unknown>;
};

/** Sign the Owner in again, so the session carries the role, on a browser that has checked in. */
async function signInCheckedIn(prisma: FixturePrisma, owner: SeededPlayerSession) {
  const login = await owner.request.post('/api/v1/auth/login', {
    data: { email: owner.email, password: 'Password123!' },
  });
  expect(await safeAnswer(login), 'the Owner signs in again').toEqual({ status: 200 });
  const { hashDeviceToken, staffDeviceCookie, trustedDeviceTtlMs } =
    await import('../../backend/modules/staff/services/staffCheckinService.mjs');
  const token = `${randomUUID()}${randomUUID()}`;
  await prisma.staffTrustedDevice.create({
    data: {
      userId: owner.userId,
      tokenHash: hashDeviceToken(token),
      expiresAt: new Date(Date.now() + trustedDeviceTtlMs),
    },
  });
  await owner.context.addCookies([
    { name: staffDeviceCookie, value: token, domain: 'localhost', path: '/', httpOnly: true },
  ]);
}

const textSessions = new WeakMap<Page, CDPSession>();

/**
 * The browser's own text size on the open page, as a player sets it. Only Chromium can be told.
 * Elsewhere the page's own size is set, which rem and em lengths follow, and the em and rem
 * breakpoints, which only follow the browser's size, are written out in px for that size.
 */
async function setTextSize(page: Page, size: number) {
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = textSessions.get(page) ?? (await page.context().newCDPSession(page));
    textSessions.set(page, session);
    await session.send('Page.setFontSizes', { fontSizes: { standard: size } });
    return;
  }
  await page.evaluate((px) => {
    document.documentElement.style.fontSize = px === 16 ? '' : `${px}px`;
    const kept = window as unknown as { breakpointsAsWritten?: Map<CSSMediaRule, string> };
    const asWritten = (kept.breakpointsAsWritten ??= new Map());
    const visit = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) {
          const written = asWritten.get(rule) ?? rule.media.mediaText;
          asWritten.set(rule, written);
          const query =
            px === 16
              ? written
              : written.replace(
                  /(\d*\.?\d+)r?em\b/g,
                  (_: string, length: string) => `${Number(length) * px}px`
                );
          if (query !== rule.media.mediaText) rule.media.mediaText = query;
        }
        if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) visit(sheet.cssRules);
  }, size);
}

/** What is wrong with the area as laid out. Empty when all is well. */
function layoutProblems(area: Locator) {
  return area.evaluate((root) => {
    const problems: string[] = [];
    const wider = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wider > 0) {
      // Name the outermost things that stick out, so a failure says where to look.
      const sticksOut = (el: Element) =>
        el.getBoundingClientRect().right > document.documentElement.clientWidth + 1;
      const culprits = Array.from(document.body.querySelectorAll('*'))
        .filter((el) => sticksOut(el) && !(el.parentElement && sticksOut(el.parentElement)))
        .slice(0, 4)
        .map((el) => `${el.tagName}.${el.getAttribute('class')} "${el.textContent?.slice(0, 40)}"`);
      problems.push(`the page scrolls sideways by ${wider}px: ${culprits.join(' | ')}`);
    }
    const words = (el: Element) => el.textContent || el.getAttribute('aria-label') || el.tagName;
    const shown = Array.from(
      root.querySelectorAll<HTMLElement>('h2, h3, p, span, label, button, input')
    ).filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 2);
    for (const el of shown) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > document.documentElement.clientWidth + 1) {
        problems.push(`off the screen: ${words(el)}`);
      }
      if (el.tagName !== 'INPUT' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        problems.push(`cut off: ${words(el)} (${el.clientWidth} of ${el.scrollWidth}px)`);
      }
    }
    for (const [i, a] of shown.entries()) {
      for (const b of shown.slice(i + 1)) {
        if (a.contains(b) || b.contains(a)) continue;
        const x = a.getBoundingClientRect();
        const y = b.getBoundingClientRect();
        const across = Math.min(x.right, y.right) - Math.max(x.left, y.left);
        const down = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
        if (across > 1 && down > 1) problems.push(`printed over: ${words(a)} and ${words(b)}`);
      }
    }
    return problems;
  });
}

async function lookAt(
  page: Page,
  where: Locator,
  state: string,
  problems: string[],
  atEachSize?: (_size: string) => Promise<void>
) {
  const shots = process.env.E2E_SHOTS_DIR;
  for (const [index, size] of sizes.entries()) {
    await setTextSize(page, size.text);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)))
      .toBeGreaterThanOrEqual(size.text);
    const found = await layoutProblems(where);
    problems.push(...found.map((problem) => `${state}, ${size.label}: ${problem}`));
    await atEachSize?.(size.label);
    if (shots) {
      // Tall enough for the whole area, between the bars that stay on the screen.
      const tall = await where.evaluate((el) => el.getBoundingClientRect().height);
      const height = Math.max(size.height, Math.ceil(tall) + (index === 2 ? 600 : 260));
      await page.setViewportSize({ width: size.width, height });
      // The bars at the top are taller with double text: stop short enough to show the heading.
      await where.evaluate(
        (el, bars) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - bars),
        index === 2 ? 250 : 120
      );
      await page.waitForTimeout(600);
      await page.screenshot({
        path: path.join(shots, `${state}-${size.label}.png`),
        animations: 'disabled',
      });
    }
  }
  await setTextSize(page, 16);
  await page.setViewportSize({ width: sizes[0].width, height: sizes[0].height });
}

async function openOffice(page: Page) {
  await page.goto('/steward', { waitUntil: 'domcontentloaded' });
  const area = page.getByRole('region', { name: 'Premium Tokens', exact: true });
  await expect(area).toBeVisible({ timeout: 30_000 });
  return area;
}

async function find(area: Locator, username: string) {
  await area.getByLabel("Player's username").fill(username);
  await area.getByRole('button', { name: 'Find' }).click();
}

const made: SeededPlayerSession[] = [];

test.afterEach(async () => {
  const sessions = made.splice(0);
  const ids = sessions.map((session) => session.userId);
  const prisma = (await loadE2ePrisma()) as unknown as FixturePrisma;
  try {
    await prisma.staffActionLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.horse.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  } finally {
    for (const session of sessions) await session.context.close();
  }
});

test('the Owner gives and takes back Premium Tokens, readable in every state', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const prisma = (await loadE2ePrisma()) as unknown as FixturePrisma;
  const wallet =
    (await import('../../backend/modules/economy/services/premiumTokenLedgerService.mjs')) as unknown as Wallet;
  const account = async (username: string) => {
    const session = await createSeededPlayerSession(browser, { username });
    made.push(session);
    return session;
  };
  const owner = await account(names.owner);
  const moon = await account(names.player);
  const willow = await account(names.staff);
  await prisma.user.update({ where: { id: owner.userId }, data: { role: 'owner' } });
  await prisma.user.update({ where: { id: willow.userId }, data: { role: 'moderator' } });
  await prisma.$transaction((tx) =>
    wallet.grantPremiumTokensTx(tx, {
      userId: moon.userId,
      amount: 4,
      source: 'membership',
      operationKey: randomUUID(),
    })
  );
  await signInCheckedIn(prisma, owner);

  const problems: string[] = [];
  const page = await owner.context.newPage();
  await page.setViewportSize({ width: sizes[0].width, height: sizes[0].height });
  let area = await openOffice(page);
  const look = (state: string) => lookAt(page, area, state, problems);
  await look('01-before-a-player');

  await find(area, 'Nobody_by_this_name');
  await expect(area.getByText('No player goes by that name.')).toBeVisible();
  await look('02-no-such-player');

  await find(area, names.player);
  await expect(area.getByText(`${names.player} has 4 Premium Tokens.`)).toBeVisible();
  await area.getByLabel('Tokens to give').fill('5');
  await look('03-ready-to-give');

  await area.getByRole('button', { name: 'Give 5 tokens' }).click();
  await expect(area.getByText(`${names.player} has 9 Premium Tokens.`)).toBeVisible();
  await expect(area.getByRole('button', { name: 'Take back 5 of 5' })).toBeVisible();
  await look('04-just-given');

  await prisma.$transaction((tx) =>
    wallet.spendPremiumTokensTx(tx, {
      userId: moon.userId,
      price: 7,
      source: 'picture',
      operationKey: randomUUID(),
    })
  );
  area = await openOffice(page);
  await find(area, names.player);
  await expect(area.getByRole('button', { name: 'Take back 2 of 5' })).toBeVisible();
  await look('05-partly-spent');

  await area.getByRole('button', { name: 'Take back 2 of 5' }).click();
  await expect(area.getByText('Taken back: 2. Written off: 3.')).toBeVisible();
  await expect(area.getByText(`${names.player} has no Premium Tokens.`)).toBeVisible();
  await look('06-taken-back');

  // A second tab gives first, so this tab's gift is refused.
  const other = await owner.context.newPage();
  const otherArea = await openOffice(other);
  await find(otherArea, names.player);
  await otherArea.getByLabel('Tokens to give').fill('3');
  await otherArea.getByRole('button', { name: 'Give 3 tokens' }).click();
  await expect(otherArea.getByText(`${names.player} has 3 Premium Tokens.`)).toBeVisible();
  await other.close();
  await area.getByLabel('Tokens to give').fill('3');
  await area.getByRole('button', { name: 'Give 3 tokens' }).click();
  await expect(area.getByText('This changed a moment ago. Look again.')).toBeVisible();
  await expect(area.getByText(`${names.player} has 3 Premium Tokens.`)).toBeVisible();
  await look('07-refused-changed-meanwhile');

  await find(area, names.staff);
  await expect(area.getByText('Tokens go only to player accounts.')).toBeVisible();
  await look('08-refused-staff-account');

  area = await openOffice(page);
  const line = page.getByText(
    `You took back 2 Premium Tokens from ${names.player} and wrote off 3`
  );
  await expect(line).toBeVisible();
  await lookAt(page, page.locator('section').filter({ has: line }).last(), '09-record', problems);

  expect(problems).toEqual([]);
});

/** Five usernames as long as a username may be (30 letters): no space to break at. */
const longNames = [
  'AlexandriaWhitmoreStewardess01',
  'BartholomewMontgomeryWinters02',
  'WilhelminaWildflowerMeadows_03',
  'MaximilianHawthorneRidgeway_04',
  'SeraphinaBlackwoodHighfield_05',
];

/** The words under these elements that are broken over two lines. */
function splitWords(page: Page, selector: string) {
  return page.evaluate((chosen) => {
    const split = new Set<string>();
    for (const element of Array.from(document.querySelectorAll(chosen))) {
      for (const node of Array.from(element.childNodes)) {
        if (node.nodeType !== 3) continue;
        for (const word of (node.textContent ?? '').matchAll(/[^\s\-/]+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const lines = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
          if (lines.size > 1) split.add(word[0]);
        }
      }
    }
    return Array.from(split);
  }, selector);
}

test('the longest usernames never push the Office sideways', async ({ browser }) => {
  test.setTimeout(300_000);
  const prisma = (await loadE2ePrisma()) as unknown as FixturePrisma;
  const accounts: SeededPlayerSession[] = [];
  for (const username of longNames) {
    const session = await createSeededPlayerSession(browser, { username });
    made.push(session);
    accounts.push(session);
  }
  const [owner, steward, player] = accounts;
  await prisma.user.update({ where: { id: owner.userId }, data: { role: 'owner' } });
  await prisma.user.update({ where: { id: steward.userId }, data: { role: 'moderator' } });
  // Five accounts seen at one address make it a "busy address", named in one line.
  for (const account of accounts) {
    await prisma.loginSighting.create({
      data: { userId: account.userId, ipAddress: '203.0.113.7', deviceHash: 'e'.repeat(64) },
    });
  }
  await prisma.staffTicket.create({
    data: {
      filedById: steward.userId,
      targetType: 'user',
      targetId: player.userId,
      category: 'Conduct',
      note: 'A long-name ticket.',
    },
  });
  await signInCheckedIn(prisma, owner);

  try {
    const problems: string[] = [];
    const broken: string[] = [];
    const page = await owner.context.newPage();
    await page.setViewportSize({ width: sizes[0].width, height: sizes[0].height });
    await openOffice(page);
    const region = (name: string) => page.getByRole('region', { name, exact: true });
    // At every state and size, labels and headings keep their words whole. A username in a
    // heading has no space to break at, so it alone may wrap.
    const look = (state: string, where: Locator) =>
      lookAt(page, where, state, problems, async (size) => {
        const split = await splitWords(
          page,
          ':is(label, legend, th, h1, h2, h3, h4), :is(label, legend, th, h1, h2, h3, h4) *'
        );
        broken.push(
          ...split
            .filter((word) => !longNames.some((name) => word.includes(name)))
            .map((word) => `${state}, ${size}: ${word}`)
        );
      });

    const busy = region('Busy addresses');
    await expect(busy.getByText(longNames[4]).first()).toBeVisible();
    await look('10-busy-addresses', busy);

    await expect(region('Stewards').getByText(steward.username).first()).toBeVisible();
    await look('11-stewards', region('Stewards'));

    await expect(region('Tickets').getByText(steward.username).first()).toBeVisible();
    await look('12-tickets', region('Tickets'));

    // An open ticket holds the reply box and the Status box.
    const tickets = region('Tickets');
    await tickets.getByRole('button', { name: new RegExp(`filed by ${steward.username}`) }).click();
    await expect(tickets.getByLabel('Status', { exact: true })).toBeVisible();
    await expect(tickets.getByLabel('Your reply')).toBeVisible();
    await look('12-ticket-open', tickets);

    const conduct = region('Conduct');
    await conduct.getByLabel('Player to review').fill(player.username);
    await conduct.getByRole('button', { name: 'Find player' }).click();
    await expect(conduct.getByRole('heading', { name: 'Same device' })).toBeVisible();
    await expect(conduct.getByLabel('Action', { exact: true })).toBeVisible();
    await expect(conduct.getByLabel('Reason')).toBeVisible();
    await look('13-conduct', conduct);

    const tokens = region('Premium Tokens');
    await find(tokens, player.username);
    await tokens.getByLabel('Tokens to give').fill('5');
    await tokens.getByRole('button', { name: 'Give 5 tokens' }).click();
    await expect(tokens.getByText(`${player.username} has 5 Premium Tokens.`)).toBeVisible();
    await expect(tokens.getByLabel('Tokens to give')).toBeVisible();
    await look('14-tokens', tokens);

    await openOffice(page);
    await expect(region('Ledger').getByText(player.username).first()).toBeVisible();
    await look('15-ledger', region('Ledger'));

    // The traits table scrolls in its own box, and the keyboard reaches and moves it.
    const traits = region('Traits');
    await expect(traits.getByRole('table')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 700 });
    await setTextSize(page, 32);
    const box = traits.getByRole('table').locator('xpath=..');
    await expect
      .poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeGreaterThan(0);
    await traits.getByRole('button', { name: 'Run tonight’s trait pass now' }).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(box).toBeFocused();
    for (let i = 0; i < 40; i += 1) await page.keyboard.press('ArrowRight');
    await expect
      .poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft))
      .toBeLessThanOrEqual(1);
    expect(await splitWords(page, 'label, th')).toEqual([]);
    await setTextSize(page, 16);
    await look('16-traits', traits);

    await region('Stewards')
      .getByRole('button', { name: `Make ${steward.username} an admin` })
      .first()
      .click();
    await expect(page.getByRole('dialog').getByLabel('Reason')).toBeVisible();
    await look('17-role-question', page.getByRole('dialog'));

    // These areas also hold small buttons, whose touch area is wider than they look, and names
    // run on into their sentence, whose boxes overlap. So only the page, what leaves the
    // screen and a cut username count here.
    const wrong = problems.filter(
      (problem) =>
        /scrolls sideways|off the screen:/.test(problem) ||
        (problem.includes('cut off:') && longNames.some((name) => problem.includes(name)))
    );
    expect(wrong).toEqual([]);
    expect(broken).toEqual([]);
  } finally {
    await prisma.staffTicket.deleteMany({ where: { filedById: steward.userId } });
  }
});

/** The four name and number fields that share their line with a Find button. */
const findFields = [
  { area: 'Conduct', label: 'Player to review', button: 'Find player' },
  { area: 'Stewards', label: "Player's username", button: 'Find' },
  { area: 'Names', label: 'Horse number', button: 'Find horse' },
  { area: 'Names', label: 'Show number', button: 'Find show' },
];

// Equoria-41bar: the button took the whole line and left the field about one letter wide.
test('every field beside Find shows a whole usual username at every size', async ({ browser }) => {
  test.setTimeout(300_000);
  const prisma = (await loadE2ePrisma()) as unknown as FixturePrisma;
  const owner = await createSeededPlayerSession(browser, { username: names.owner });
  made.push(owner);
  await prisma.user.update({ where: { id: owner.userId }, data: { role: 'owner' } });
  await signInCheckedIn(prisma, owner);

  const page = await owner.context.newPage();
  await page.setViewportSize({ width: sizes[0].width, height: sizes[0].height });
  await openOffice(page);
  for (const size of sizes) {
    await setTextSize(page, size.text);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)))
      .toBeGreaterThanOrEqual(size.text);
    for (const { area, label, button } of findFields) {
      const region = page.getByRole('region', { name: area, exact: true });
      const field = region.getByLabel(label, { exact: true });
      await field.fill('Willowmere');
      const find = region.getByRole('button', { name: button, exact: true });
      // Boxes are measured from the form's own corner: x, y, width, height.
      const box = (el: Element) => {
        const own = el.getBoundingClientRect();
        const form = el.closest('form')!.getBoundingClientRect();
        return [own.x - form.x, own.y - form.y, own.width, own.height].map(Math.round);
      };
      const fieldBox = await field.evaluate(box);
      const buttonBox = await find.evaluate(box);
      const { shown, needed } = await field.evaluate((el) => ({
        shown: el.clientWidth,
        needed: el.scrollWidth,
      }));
      const which = `${size.label}, ${label}`;
      console.log(
        `${which}: field ${fieldBox}, button ${buttonBox}, shows ${shown} of ${needed}px`
      );
      expect.soft(needed, `${which}: the ten letters fit`).toBeLessThanOrEqual(shown);
      if (size.label === 'computer') {
        expect
          .soft(buttonBox[0], `${which}: the button stays beside`)
          .toBeGreaterThanOrEqual(fieldBox[0] + fieldBox[2]);
      }
    }
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect.soft(wider, `${size.label}: no sideways scrolling`).toBe(0);
  }
});

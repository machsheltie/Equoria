/**
 * Equoria-e31ko.1 (slice 4): the structural and seam call-shape parts of rule R6 (design
 * draft X-02, rounds 6 to 8). One planted violation per rule, plus the shapes that must
 * pass. Pure syntax checks over source text, plus one temporary tree for the wiring.
 */

import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkAvatarFirewall } from '../../scripts/lib/avatarFirewall.mjs';
import { checkProtectedStructure } from '../../scripts/lib/avatarFirewallStructure.mjs';
import { checkSeamCallShape } from '../../scripts/lib/avatarFirewallSeam.mjs';

const realRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const relationFields = new Set(['attireEntries', 'horses', 'user']);
const structure = (source, relPath = 'backend/modules/users/rules/avatarX.mjs') =>
  checkProtectedStructure({ source, relPath, relationFields });
const seam = source => checkSeamCallShape({ source, relPath: 'backend/modules/economy/services/channel.mjs' });

describe('R6 structure: what a protected file may export', () => {
  it('passes functions, frozen values, literal constants, an Error subclass and plain delegate queries', () => {
    const source = `
      import express from 'express';
      export const limit = 5;
      export const names = Object.freeze({ a: 1 });
      export const pick = row => row.id;
      export class Refused extends Error {}
      export async function read(tx, userId) {
        return tx.attireEntry.findMany({ where: { userId }, select: { id: true } });
      }
      export function view(avatar) {
        const byId = {};
        for (const e of avatar.entries) { byId[e.id] = e.color; }
        return { success: true, data: { avatar, keys: Object.keys(byId) } };
      }
    `;
    expect(structure(source)).toEqual([]);
  });

  it('passes the router a Routes file creates and fails any other default', () => {
    const router = "import express from 'express';\nconst router = express.Router();\nexport default router;\n";
    expect(structure(router, 'backend/modules/users/routes/avatarRoutes.mjs')).toEqual([]);
    expect(structure(router)).toHaveLength(1);
    expect(structure('export default { a: 1 };\n')).toHaveLength(1);
  });

  it.each([
    ['export *', "export * from './x.mjs';\n"],
    ['export let', 'export let counter = 0;\n'],
    ['an exported plain object', 'export const table = { a: 1 };\n'],
    ['an exported call result', 'export const built = makeIt();\n'],
    ['an exported class that is not an Error', 'export class Holder {}\n'],
    ['a named export of a non-frozen object', 'const o = { a: 1 };\nexport { o };\n'],
  ])('fails %s', (_name, source) => {
    expect(structure(source).join('\n')).toMatch(/R6 .*:\d+ /);
  });
});

describe('R6 structure: no query fragment leaves a Prisma call', () => {
  it.each([
    ['a returned include', 'export function f() { return { include: { attireEntries: true } }; }'],
    ['an assigned where', 'export function f() { const q = { where: { id: 1 } }; return q; }'],
    ['a spread-merged key by shorthand', 'export function f(orderBy) { return { ...base, orderBy }; }'],
    ['the avatar key with an object value', 'export function f() { const x = { avatar: { base: 1 } }; return x; }'],
    ['a relation key with true', 'export function f() { const x = { horses: true }; return x; }'],
    ['a fragment passed to a non-Prisma call', 'export function f() { return helper({ select: { id: true } }); }'],
    ['a computed string-join key', "export function f() { const q = { ['wh' + 'ere']: 1 }; return q; }"],
  ])('fails %s', (_name, source) => {
    expect(structure(source).join('\n')).toMatch(/query fragment/);
  });

  it('allows fragments inside a delegate call argument, nested and conditional', () => {
    const source = `export async function f(tx, userId, wide) {
      return tx.user.findUnique(wide ? { where: { id: userId }, include: { attireEntries: true } } : { where: { id: userId } });
    }`;
    expect(structure(source)).toEqual([]);
  });
});

describe('R6 structure: Prisma arguments built a step at a time', () => {
  it.each([
    ['a member assignment', 'export function f() { const a = {}; a.include = {}; return a; }'],
    [
      'a nested relation write',
      'export function f() { const a = { include: {} }; a.include.attireEntries = true; return a; }',
    ],
    ['a bracket write with a joined key', "export function f() { const a = {}; a['incl' + 'ude'] = {}; return a; }"],
    ['a template key', 'export function f() { const a = {}; a[`where`] = {}; return a; }'],
    [
      'a key folded through a const',
      "const k = 'attire' + 'Entries';\nexport function f() { const a = {}; a[k] = true; return a; }",
    ],
    ['a logical assignment', 'export function f(a) { a.select ||= {}; return a; }'],
    [
      'Object.defineProperty with a literal key',
      "export function f(a) { Object.defineProperty(a, 'select', { value: 1 }); return a; }",
    ],
    ['Reflect.set with a literal key', "export function f(a) { Reflect.set(a, 'orderBy', 1); return a; }"],
    [
      'Object.defineProperties with a fragment key',
      'export function f(a) { Object.defineProperties(a, { where: { value: 1 } }); return a; }',
    ],
    ['Object.fromEntries over a literal pair', "export function f() { return Object.fromEntries([['where', {}]]); }"],
    ['Object.fromEntries over a binding', 'export function f(pairs) { return Object.fromEntries(pairs); }'],
  ])('fails %s', (_name, source) => {
    expect(structure(source).join('\n')).toMatch(/R6 /);
  });

  it.each([
    ['an alias of fromEntries', 'const fe = Object.fromEntries;\nexport function f() { return fe([]); }'],
    ['an alias of Object', 'const O = Object;\nexport function f() { return O.keys({}); }'],
    ['a destructured helper', 'const { assign } = Object;\nexport function f(a) { return assign(a, {}); }'],
    ['a helper passed as a value', 'export function f(list) { return list.reduce(Object.assign, {}); }'],
    ['.call on a helper', 'export function f(a) { return Object.assign.call(null, a); }'],
    ['globalThis.Object', 'export function f() { return globalThis.Object; }'],
    ['an alias of Reflect', 'const R = Reflect;\nexport function f() { return R; }'],
  ])('fails closed on %s', (_name, source) => {
    expect(structure(source).join('\n')).toMatch(/R6 /);
  });

  it('leaves plain reads and non-fragment writes alone', () => {
    const source = `export function f(entries) {
      const out = {};
      out.total = entries.length;
      out.names = Object.keys(Object.freeze({ a: 1 }));
      Object.assign(out, { color: 'x' });
      return Object.fromEntries([['id', 1]]);
    }`;
    expect(structure(source)).toEqual([]);
  });
});

describe('R6 structure: Prisma helpers and type names', () => {
  it('fails Prisma.validator, and Prisma.sql outside a raw call', () => {
    expect(structure('export function f() { return Prisma.validator()({}); }').join('\n')).toMatch(/Prisma.validator/);
    expect(structure('export function f() { return Prisma.sql`select 1`; }').join('\n')).toMatch(/Prisma.sql/);
    expect(structure('export function f() { return Prisma.join([1]); }').join('\n')).toMatch(/Prisma.join/);
  });

  it('allows Prisma.sql as an argument of $queryRaw or $executeRaw', () => {
    expect(structure('export async function f(tx) { return tx.$queryRaw(Prisma.sql`select 1`); }')).toEqual([]);
  });

  it('fails a JSDoc tag naming a Prisma argument type, and passes a plain one', () => {
    expect(structure('/** @returns {Prisma.UserInclude} */\nexport function f() { return 1; }').join('\n')).toMatch(
      /JSDoc/,
    );
    expect(
      structure('/** @param {Prisma.AttireEntryWhereInput} w */\nexport function f(w) { return w; }').join('\n'),
    ).toMatch(/JSDoc/);
    expect(structure('/** @param {string} w */\nexport function f(w) { return w; }')).toEqual([]);
  });
});

describe('R6 structure: wiring into the gate', () => {
  it('fails a protected file in a real tree and ignores the same text in a test file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-r6s-'));
    try {
      const put = (rel, text) => {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), text);
      };
      put('backend/modules/users/rules/avatarQuery.mjs', 'export function f() { return { include: {} }; }\n');
      put('backend/modules/users/__tests__/avatarQuery.test.mjs', 'export const x = { include: {} };\n');
      const found = checkAvatarFirewall({ repoRoot: root, seamFiles: [] });
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/avatarQuery\.mjs:1 a query fragment/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('runs the seam rules on the files it is given and flags a missing file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-r6seam-'));
    try {
      fs.mkdirSync(path.join(root, 'backend'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'backend/channel.mjs'),
        "import { grantAttireEntryTx } from './g.mjs';\nexport async function f() { await grantAttireEntryTx(prisma, {}); }\n",
      );
      const found = checkAvatarFirewall({ repoRoot: root, seamFiles: ['backend/channel.mjs', 'backend/gone.mjs'] });
      expect(found.join('\n')).toMatch(/channel\.mjs:2 grantAttireEntryTx sits in a nested function/);
      expect(found.join('\n')).toMatch(/gone\.mjs:1 a reviewed seam file does not exist/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

const inTx = (before, after = '', extra = '') => `
import { grantAttireEntryTx } from '../../users/index.mjs';
import { NotEnough } from './errors.mjs';
export async function pay(userId) {
  await prisma.$transaction(async tx => {
    ${before}
    await grantAttireEntryTx(tx, { userId, itemId: 'a', color: 'b', origin: 'shop', originRef: null });
    ${after}
  });
  ${extra}
}
`;

describe('R6 seam call shape: inside the transaction', () => {
  it('passes the seam as the last operation, with every other write first', () => {
    expect(seam(inTx('await tx.user.update({ where: { id: userId }, data: { money: { decrement: 500 } } });'))).toEqual(
      [],
    );
  });

  it('passes the seam in a for-of body and in an if', () => {
    const source = `
import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(items) {
  await prisma.$transaction(async tx => {
    for (const item of items) {
      if (item.ok) { await grantAttireEntryTx(tx, { itemId: item.id }); }
    }
  });
}`;
    expect(seam(source)).toEqual([]);
  });

  it.each([
    ['a bound result', 'const done = await grantAttireEntryTx(tx, {});'],
    ['a returned result', 'return grantAttireEntryTx(tx, {});'],
    ['a chained result', 'await grantAttireEntryTx(tx, {}).then(() => 1);'],
    ['a missing await', 'grantAttireEntryTx(tx, {});'],
    ['an argument that is not an object literal', 'await grantAttireEntryTx(tx, args);'],
  ])('fails %s', (_name, line) => {
    const source = `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(args) { await prisma.$transaction(async tx => { ${line} }); }`;
    expect(seam(source).join('\n')).toMatch(/exact statement/);
  });

  it('fails a try block, a nested function and a Promise combinator around the seam', () => {
    const wrap = body => `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(list) { await prisma.$transaction(async tx => { ${body} }); }`;
    expect(seam(wrap('try { await grantAttireEntryTx(tx, {}); } catch (e) { logger.warn(e); }')).join('\n')).toMatch(
      /try block/,
    );
    expect(seam(wrap('list.forEach(async x => { await grantAttireEntryTx(tx, {}); });')).join('\n')).toMatch(
      /nested function/,
    );
    expect(
      seam(wrap('await Promise.all([1].map(async () => { await grantAttireEntryTx(tx, {}); }));')).join('\n'),
    ).toMatch(/nested function/);
  });

  it('fails a seam outside any transaction callback and one on the wrong parameter', () => {
    const outside = `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(tx) { await grantAttireEntryTx(tx, {}); }`;
    expect(seam(outside).join('\n')).toMatch(/nested function/);
    const wrong = `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(other) { await prisma.$transaction(async tx => { await grantAttireEntryTx(other, {}); }); }`;
    expect(seam(wrong).join('\n')).toMatch(/transaction parameter/);
  });
});

describe('R6 seam call shape: after the seam', () => {
  it('allows only tx operations and other seams after it', () => {
    expect(
      seam(
        inTx(
          '',
          "await tx.user.update({ where: { id: userId }, data: { money: 1 } });\n    await grantAttireEntryTx(tx, { itemId: 'c' });\n    const n = 1; if (n) { return; }",
        ),
      ),
    ).toEqual([]);
  });

  it.each([
    ['a plain call', 'recordGranted();', /a call after a grant seam/],
    ['a logger call', "logger.info('granted');", /a call after a grant seam/],
    ['a map call', 'ids.map(x => x);', /a call after a grant seam/],
    ['Object.assign', 'Object.assign(state, {});', /a call after a grant seam/],
    ['an optional call', 'hook?.();', /a call after a grant seam/],
    ['new', 'const d = new Date();', /`new`/],
    ['delete', 'delete state.a;', /`delete`/],
    ['an outer assignment', 'granted = true;', /binding declared after/],
    ['a member write', 'row.done = true;', /binding declared after/],
    ['an update expression', 'stats.granted++;', /binding declared after/],
    ['an arrow', 'const f = () => 1;', /no function/],
    ['a return with a value', 'return userId;', /return with a value/],
    ['a tagged template that is not a tx raw tag', 'await sql`select 1`;', /tagged template/],
    ['an await of a non-call', 'await somePromise;', /only an allowed call/],
    ['a call nested in an argument', 'await tx.user.update({ data: { a: tx.user.count() } });', /inside another call/],
    ['an unapproved Tx helper', 'await writeLogTx(tx, {});', /a call after a grant seam/],
  ])('fails %s', (_name, after, pattern) => {
    expect(seam(inTx('', after)).join('\n')).toMatch(pattern);
  });

  it('treats the whole body of an enclosing for-of loop as after the seam', () => {
    const source = `
import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(items) {
  await prisma.$transaction(async tx => {
    for (const item of items) {
      notify(item);
      await grantAttireEntryTx(tx, { itemId: item });
    }
  });
}`;
    expect(seam(source).join('\n')).toMatch(/a call after a grant seam/);
  });

  it('allows a tx raw tagged template and an approved Tx helper from the reviewed list', () => {
    const tagged = inTx('', 'await tx.$executeRaw`select 1`;');
    expect(seam(tagged)).toEqual([]);
    const helper = inTx('', 'await writeLogTx(tx, { a: 1 });');
    expect(
      checkSeamCallShape({ source: helper, relPath: 'a.mjs', postSeamFunctions: [{ name: 'writeLogTx' }] }),
    ).toEqual([]);
  });
});

describe('R6 seam call shape: around the transaction', () => {
  const caller = (body, imports = '') => `import { grantAttireEntryTx } from '../../users/index.mjs';
import { NotEnough } from './errors.mjs';
${imports}
async function pay(userId) {
  return prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { userId }); });
}
${body}`;

  it('fails a transaction that is not awaited directly', () => {
    expect(seam(caller('')).join('\n')).toMatch(/awaited directly/);
    const chained = `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function pay(u) { await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { u }); }).catch(() => 1); }`;
    expect(seam(chained).join('\n')).toMatch(/awaited directly/);
  });

  const awaited = tail => `import { grantAttireEntryTx } from '../../users/index.mjs';
import { NotEnough } from './errors.mjs';
export async function pay(res, next, userId) {
  ${tail}
}
const tx0 = 0;`;
  const txStatement = 'await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { userId }); });';

  it('passes the HTTP shape and fails every deviation from it', () => {
    const http = `try { ${txStatement} } catch (err) { if (err instanceof NotEnough) { return res.status(402).json({ ok: false }); } throw err; }`;
    expect(seam(awaited(http))).toEqual([]);
    const next = http.replace('throw err;', 'return next(err);');
    expect(seam(awaited(next))).toEqual([]);
    const swallow = `try { ${txStatement} } catch (err) { logger.warn(err); }`;
    expect(seam(awaited(swallow)).join('\n')).toMatch(/catch around a grant seam/);
    const plainError = http.replace('NotEnough', 'Error');
    expect(seam(awaited(plainError)).join('\n')).toMatch(/catch around a grant seam/);
    const extra = http.replace('throw err;', 'recordFailure(err); throw err;');
    expect(seam(awaited(extra)).join('\n')).toMatch(/catch around a grant seam/);
    const other = http.replace('throw err;', 'throw new Error("x");');
    expect(seam(awaited(other)).join('\n')).toMatch(/catch around a grant seam/);
  });

  it('fails a finally block of any kind', () => {
    const fin = `try { ${txStatement} } finally { cleanup(); }`;
    expect(seam(awaited(fin)).join('\n')).toMatch(/may not have a finally/);
  });

  const job = (inner, trailing = '') => `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function nightly(list) {
  for (const row of list) {
    ${inner}
    ${trailing}
  }
}`;
  const loopTx = 'await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { row }); });';

  it('passes the terminal log shape in a job loop', () => {
    expect(seam(job(`try { prepare(row); ${loopTx} } catch (err) { logger.error(err); continue; }`))).toEqual([]);
    expect(seam(job(`try { ${loopTx} } catch (err) { logger.error(err); }`))).toEqual([]);
  });

  it.each([
    ['work after the try in the iteration', `try { ${loopTx} } catch (err) { logger.error(err); }`, 'counted += 1;'],
    ['a try that does not end with the await', `try { ${loopTx} done(row); } catch (err) { logger.error(err); }`, ''],
    ['a catch doing more than logging', `try { ${loopTx} } catch (err) { failed.push(row); }`, ''],
    ['a labeled continue', `try { ${loopTx} } catch (err) { logger.error(err); continue outer; }`, ''],
    ['a break', `try { ${loopTx} } catch (err) { logger.error(err); break; }`, ''],
    ['a finally', `try { ${loopTx} } catch (err) { logger.error(err); } finally { tick(); }`, ''],
    [
      'a bound result',
      `try { const r = ${loopTx.replace('await ', 'await ')} } catch (err) { logger.error(err); }`,
      '',
    ],
  ])('fails %s', (_name, inner, trailing) => {
    const found = seam(job(inner, trailing));
    expect(found.length).toBeGreaterThan(0);
  });

  it('fails a log-shape catch with no loop around it', () => {
    const source = `import { grantAttireEntryTx } from '../../users/index.mjs';
export async function once() {
  try { ${loopTx} } catch (err) { logger.error(err); }
}`;
    expect(seam(source).join('\n')).toMatch(/catch around a grant seam/);
  });

  it('follows same-file callers and fails a call that is not awaited or a function used as a value', () => {
    const fn =
      'async function grant(row) { await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { row }); }); }';
    const head = "import { grantAttireEntryTx } from '../../users/index.mjs';\n";
    const good = `${head}${fn}
export async function nightly(list) { for (const row of list) { try { await grant(row); } catch (err) { logger.error(err); } } }`;
    expect(seam(good)).toEqual([]);
    const swallowed = `${head}${fn}
export async function nightly(list) { for (const row of list) { try { await grant(row); } catch (err) { logger.error(err); } count(); } }`;
    expect(seam(swallowed).join('\n')).toMatch(/catch around a grant seam/);
    const unawaited = `${head}${fn}\nexport function nightly(row) { grant(row); }`;
    expect(seam(unawaited).join('\n')).toMatch(/must be awaited directly/);
    const stored = `${head}${fn}\nexport const handlers = [grant];`;
    expect(seam(stored).join('\n')).toMatch(/passed or stored as a value/);
    const inAll = `${head}${fn}\nexport async function nightly(rows) { await Promise.all(rows.map(row => grant(row))); }`;
    expect(seam(inAll).join('\n')).toMatch(/must be awaited directly/);
  });

  it('requires every chain function to end with its bare await for the log shape', () => {
    const head = "import { grantAttireEntryTx } from '../../users/index.mjs';\n";
    const trailing = `${head}async function grant(row) { await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, { row }); }); recordGranted(row); }
export async function nightly(list) { for (const row of list) { try { await grant(row); } catch (err) { logger.error(err); } } }`;
    expect(seam(trailing).join('\n')).toMatch(/catch around a grant seam/);
  });

  it('ends the chain at a router registration', () => {
    const source = `import { grantAttireEntryTx } from '../../users/index.mjs';
async function grantRoute(req, res) { await prisma.$transaction(async tx => { await grantAttireEntryTx(tx, {}); }); res.end(); }
router.post('/grant', grantRoute);`;
    expect(seam(source)).toEqual([]);
  });
});

describe('R6 pinned token exception', () => {
  const pinned = 'backend/modules/events/services/weeklyTaskPurge.mjs';
  const treeWith = text => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-r6pin-'));
    fs.mkdirSync(path.dirname(path.join(root, pinned)), { recursive: true });
    fs.writeFileSync(path.join(root, pinned), text);
    return root;
  };

  it('blanks exactly one occurrence of the pinned text and fails a second', () => {
    const one = treeWith('export const n = db => db.attireEntry.count({ where: { a: 1 } });\n');
    const two = treeWith(
      'export const n = db => db.attireEntry.count({ where: { a: 1 } });\nexport const m = db => db.attireEntry.count({ where: { b: 2 } });\n',
    );
    try {
      expect(checkAvatarFirewall({ repoRoot: one, seamFiles: [] })).toEqual([]);
      const found = checkAvatarFirewall({ repoRoot: two, seamFiles: [] });
      expect(found.length).toBeGreaterThan(0);
      expect(found.join('\n')).toMatch(/weeklyTaskPurge\.mjs:\d+/);
    } finally {
      fs.rmSync(one, { recursive: true, force: true });
      fs.rmSync(two, { recursive: true, force: true });
    }
  });
});

describe('R6 structure and seams on the real repository', () => {
  it('passes with the reviewed seam list', () => {
    expect(checkAvatarFirewall({ repoRoot: realRoot })).toEqual([]);
  });
});

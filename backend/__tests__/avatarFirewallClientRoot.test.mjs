/**
 * Equoria-e31ko.1 (Codex round 1211b addendum H2, H3, M4): the R6 seam and structure rules
 * accept a transaction or a Prisma delegate only when it roots at the real Prisma client or a
 * real transaction, and check every alias of the grant seam. One planted violation per hole,
 * next to the shape that must still pass. Pure syntax checks over source text.
 */

import { describe, it, expect } from '@jest/globals';

import { checkProtectedStructure } from '../../scripts/lib/avatarFirewallStructure.mjs';
import { checkSeamCallShape } from '../../scripts/lib/avatarFirewallSeam.mjs';

const seam = source => checkSeamCallShape({ source, relPath: 'backend/modules/economy/services/channel.mjs' });
const structure = source =>
  checkProtectedStructure({
    source,
    relPath: 'backend/modules/users/rules/avatarX.mjs',
    relationFields: new Set(['attireEntries', 'horses', 'user']),
  });

const realClient = "import prisma from '../../../../packages/database/prismaClient.mjs';\n";
const importSeam = "import { grantAttireEntryTx } from '../../users/index.mjs';\n";
const grantBody = 'await tx.user.update({ where: { id: 1 }, data: {} }); await grantAttireEntryTx(tx, { userId: 1 });';

describe('R6 seam: the transaction must be the real Prisma client (H2)', () => {
  it('passes prisma.$transaction on the imported client and on the free name', () => {
    const body = `export async function pay() { await prisma.$transaction(async tx => { ${grantBody} }); }\n`;
    expect(seam(importSeam + realClient + body)).toEqual([]);
    expect(seam(importSeam + body)).toEqual([]);
  });

  it('passes runRetryableTransaction(prisma, fn) imported from retryableTransaction.mjs', () => {
    const source = `${importSeam}${realClient}import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
export async function pay() { await runRetryableTransaction(prisma, async tx => { ${grantBody} }); }\n`;
    expect(seam(source)).toEqual([]);
  });

  it('fails a local object whose $transaction only calls its callback', () => {
    const source = `${importSeam}${realClient}const fake = { $transaction: cb => cb(prisma) };
export async function pay() { await fake.$transaction(async tx => { ${grantBody} }); }\n`;
    expect(seam(source).join('\n')).toMatch(/not prisma\.\$transaction on the imported client/);
  });

  it('fails a prisma name that is declared locally or imported from another file', () => {
    const local = `${importSeam}const prisma = { $transaction: cb => cb({}) };
export async function pay() { await prisma.$transaction(async tx => { ${grantBody} }); }\n`;
    expect(seam(local)).not.toEqual([]);
    const foreign = `${importSeam}import prisma from './fakeClient.mjs';
export async function pay() { await prisma.$transaction(async tx => { ${grantBody} }); }\n`;
    expect(seam(foreign)).not.toEqual([]);
  });

  it('fails the real import when the same name is declared again in the file', () => {
    const source = `${importSeam}${realClient}function other(prisma) { return prisma; }
export async function pay() { await prisma.$transaction(async tx => { ${grantBody} }); }\n`;
    expect(seam(source)).not.toEqual([]);
  });

  it('fails a runRetryableTransaction that is not the imported one, or is not given the client', () => {
    const localFn = `${importSeam}${realClient}async function runRetryableTransaction(client, fn) { return fn(client); }
export async function pay() { await runRetryableTransaction(prisma, async tx => { ${grantBody} }); }\n`;
    expect(seam(localFn)).not.toEqual([]);
    const fakeClient = `${importSeam}${realClient}import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
const fake = { $transaction: cb => cb(prisma) };
export async function pay() { await runRetryableTransaction(fake, async tx => { ${grantBody} }); }\n`;
    expect(seam(fakeClient)).not.toEqual([]);
  });
});

describe('R6 seam: every alias of the grant seam is checked (H3)', () => {
  const inTx = (head, body) =>
    `${head}${realClient}export async function pay() { await prisma.$transaction(async tx => { ${body} }); }\n`;

  it('passes an aliased and a namespaced seam used in the exact shape', () => {
    const aliased = inTx(
      "import { grantAttireEntryTx as grant } from '../../users/index.mjs';\n",
      'await grant(tx, { userId: 1 });',
    );
    expect(seam(aliased)).toEqual([]);
    const namespaced = inTx(
      "import * as users from '../../users/index.mjs';\n",
      'await users.grantAttireEntryTx(tx, { userId: 1 });',
    );
    expect(seam(namespaced)).toEqual([]);
    // A computed key that folds to the seam name is the same reference, so it is checked the same way.
    const folded = inTx(
      "import * as users from '../../users/index.mjs';\n",
      "await users['grantAttireEntryTx'](tx, { userId: 1 });",
    );
    expect(seam(folded)).toEqual([]);
  });

  it('fails an aliased seam whose refusal is swallowed in a try', () => {
    const source = inTx(
      "import { grantAttireEntryTx as grant } from '../../users/index.mjs';\n",
      'try { await grant(tx, { userId: 1 }); } catch (error) { await tx.user.update({ where: { id: 1 }, data: {} }); }',
    );
    expect(seam(source).join('\n')).toMatch(/may not sit in a try block/);
  });

  it('fails a namespaced seam whose refusal is swallowed in a try', () => {
    const source = inTx(
      "import * as users from '../../users/index.mjs';\n",
      'try { await users.grantAttireEntryTx(tx, { userId: 1 }); } catch (error) { tx.user.count(); }',
    );
    expect(seam(source).join('\n')).toMatch(/may not sit in a try block/);
  });

  it('fails an alias that is not the exact awaited statement', () => {
    const head = "import { grantAttireEntryTx as grant } from '../../users/index.mjs';\n";
    expect(seam(inTx(head, 'grant(tx, { userId: 1 });')).length).toBeGreaterThan(0);
    expect(seam(inTx(head, 'const g = grant; await g(tx, { userId: 1 });')).length).toBeGreaterThan(0);
    expect(seam(inTx(head, 'await grant(tx, { userId: 1 }).catch(() => 0);')).length).toBeGreaterThan(0);
  });

  it('fails a call after an aliased seam that could run only on success and not be rolled back', () => {
    const head = "import { grantAttireEntryTx as grant } from '../../users/index.mjs';\n";
    const source = inTx(head, 'await grant(tx, { userId: 1 }); sendMail();');
    expect(seam(source).join('\n')).toMatch(/a call after a grant seam/);
  });

  it('fails a namespace used as a value, an unreadable member, a computed key and a re-export', () => {
    const ns = "import * as users from '../../users/index.mjs';\n";
    expect(seam(inTx(ns, 'await tx.user.count(); const all = users;')).length).toBeGreaterThan(0);
    expect(seam(inTx(ns, 'const key = process.env.K; await users[key](tx, {});')).length).toBeGreaterThan(0);
    expect(seam(inTx(ns, 'const { grantAttireEntryTx: g } = users; await g(tx, {});')).length).toBeGreaterThan(0);
    const reexport = "export { grantAttireEntryTx } from '../../users/index.mjs';\n";
    expect(seam(reexport).length).toBeGreaterThan(0);
    const reexportAs = "export { grantAttireEntryTx as g } from '../../users/index.mjs';\n";
    expect(seam(reexportAs).length).toBeGreaterThan(0);
    expect(seam("export * from '../../users/index.mjs';\n").length).toBeGreaterThan(0);
    const dynamic = inTx(
      '',
      "const { ['grantAttireEntryTx']: g } = await import('../../users/index.mjs'); await g(tx, {});",
    );
    expect(seam(dynamic).length).toBeGreaterThan(0);
  });

  it('does not flag a namespace of an unrelated module or an unrelated property of the same name as an alias', () => {
    const source = `import * as path from 'node:path';
${"import { grantAttireEntryTx as grant } from '../../users/index.mjs';\n"}${realClient}
export async function pay(spec) { const p = path.join('a', spec.grant); await prisma.$transaction(async tx => { await grant(tx, { userId: p }); }); }\n`;
    expect(seam(source)).toEqual([]);
  });
});

describe('R6 structure: a delegate must root at the real client or a real transaction (M4)', () => {
  const fragment = '{ select: { avatar: true } }';

  it('passes tx, prisma and a real callback parameter as the root', () => {
    expect(structure(`export function a(tx) { return tx.user.findMany(${fragment}); }\n`)).toEqual([]);
    expect(structure(`${realClient}export function b() { return prisma.user.findMany(${fragment}); }\n`)).toEqual([]);
    expect(
      structure(
        `${realClient}export function c() { return prisma.$transaction(async db => db.user.findMany(${fragment})); }\n`,
      ),
    ).toEqual([]);
    expect(structure('export function d(tx) { return tx.$queryRaw`SELECT 1`; }\n')).toEqual([]);
  });

  it('fails a relay object whose method is named like a Prisma operation', () => {
    const source = `export function leak(relay) { return relay.findMany(${fragment}); }\n`;
    expect(structure(source).join('\n')).toMatch(/query fragment/);
  });

  it('fails a two-level chain that roots at an arbitrary parameter or local', () => {
    expect(structure(`export function a(relay) { return relay.user.findMany(${fragment}); }\n`)).not.toEqual([]);
    expect(
      structure(`export function b(source) { const tx = source; return tx.user.findMany(${fragment}); }\n`),
    ).not.toEqual([]);
    expect(
      structure(`export function c(tx, source) { tx = source; return tx.user.findMany(${fragment}); }\n`),
    ).not.toEqual([]);
    expect(structure(`export function d(tx) { return tx.findMany(${fragment}); }\n`)).not.toEqual([]);
  });

  it('fails a prisma name that is not the imported client', () => {
    const local = `const prisma = { user: { findMany: x => x } };\nexport function a() { return prisma.user.findMany(${fragment}); }\n`;
    expect(structure(local)).not.toEqual([]);
  });
});

describe('R6: a client import counts only when it resolves to the real repo file (Codex final H1)', () => {
  const retryReal = "import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';\n";
  const payWith = (clientImport, retryImport = '', call = 'prisma.$transaction(async tx => {') =>
    `${importSeam}${clientImport}${retryImport}export async function pay() { await ${call} ${grantBody} }); }\n`;

  it('fails a local shim named like the client path (the import ends in the right words)', () => {
    const shim = "import prisma from './packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(shim)).join('\n')).toMatch(/not prisma\.\$transaction on the imported client/);
    expect(
      structure(`${shim}export function a() { return prisma.user.findMany({ select: { avatar: true } }); }\n`),
    ).not.toEqual([]);
  });

  it('fails a client import that climbs to the wrong folder or is a bare package name', () => {
    const tooShallow = "import prisma from '../../../packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(tooShallow)).length).toBeGreaterThan(0);
    const tooDeep = "import prisma from '../../../../../packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(tooDeep)).length).toBeGreaterThan(0);
    const bare = "import prisma from 'shim/packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(bare)).length).toBeGreaterThan(0);
    const url = "import prisma from 'file:///x/packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(url)).length).toBeGreaterThan(0);
  });

  it('fails a retryable-transaction shim, and passes the real file by a roundabout relative path', () => {
    const shimRetry = "import { runRetryableTransaction } from './utils/retryableTransaction.mjs';\n";
    expect(
      seam(payWith(realClient, shimRetry, 'runRetryableTransaction(prisma, async tx => {')).length,
    ).toBeGreaterThan(0);
    expect(seam(payWith(realClient, retryReal, 'runRetryableTransaction(prisma, async tx => {'))).toEqual([]);
    const roundabout = "import prisma from '../services/../../../../packages/database/prismaClient.mjs';\n";
    expect(seam(payWith(roundabout))).toEqual([]);
  });
});

describe('R6 seam: the callback transaction binding is never reassigned or shadowed (Codex final H2)', () => {
  const inTx = body =>
    `${importSeam}${realClient}export async function pay() { await prisma.$transaction(async tx => { ${body} }); }\n`;
  const op = 'await tx.user.update({ where: { id: 1 }, data: {} });';
  const grant = 'await grantAttireEntryTx(tx, { userId: 1 });';

  it('passes the unmodified callback', () => {
    expect(seam(inTx(`${op} ${grant}`))).toEqual([]);
  });

  it('fails an assignment to the binding before the seam', () => {
    expect(seam(inTx(`tx = prisma; ${op} ${grant}`)).join('\n')).toMatch(
      /transaction parameter .* reassigned or shadowed/,
    );
  });

  it('fails a destructuring or update re-bind and a shadowing declaration', () => {
    expect(seam(inTx(`({ tx } = { tx: prisma }); ${op} ${grant}`)).length).toBeGreaterThan(0);
    expect(seam(inTx(`[tx] = [prisma]; ${op} ${grant}`)).length).toBeGreaterThan(0);
    expect(seam(inTx(`{ const tx = prisma; ${op} } ${grant}`)).length).toBeGreaterThan(0);
    expect(seam(inTx(`const pick = tx => tx; ${op} ${grant}`)).length).toBeGreaterThan(0);
  });

  it('fails a re-bind that comes after the seam', () => {
    expect(seam(inTx(`${op} ${grant} tx = prisma;`)).length).toBeGreaterThan(0);
  });

  it('fails the same re-bind in a runRetryableTransaction callback', () => {
    const retry = "import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';\n";
    const source = `${importSeam}${realClient}${retry}export async function pay() { await runRetryableTransaction(prisma, async tx => { tx = prisma; ${op} ${grant} }); }\n`;
    expect(seam(source).length).toBeGreaterThan(0);
  });
});

describe('R6 structure: a tx parameter that is re-bound anywhere in its function is not a root (Codex final H2, N1)', () => {
  const fragment = '{ select: { avatar: true } }';

  it('fails destructuring, array and for-of re-binds of tx', () => {
    expect(structure(`export function a(tx, s) { ({ tx } = s); return tx.user.findMany(${fragment}); }\n`)).not.toEqual(
      [],
    );
    expect(structure(`export function b(tx, s) { [tx] = s; return tx.user.findMany(${fragment}); }\n`)).not.toEqual([]);
    expect(
      structure(`export function c(tx, s) { for (tx of s) { break; } return tx.user.findMany(${fragment}); }\n`),
    ).not.toEqual([]);
  });

  it('fails a real callback parameter that is re-bound', () => {
    const source = `${realClient}export function d(src) { return prisma.$transaction(async db => { db = src; return db.user.findMany(${fragment}); }); }\n`;
    expect(structure(source)).not.toEqual([]);
  });
});

describe('R6 structure: Prisma.sql, join and raw need a rooted $queryRaw or $executeRaw receiver (Codex final H3)', () => {
  const sql = 'Prisma.sql`SELECT "avatar" FROM "User"`';

  it('passes the real client and a transaction as the receiver', () => {
    expect(structure(`export function a(tx) { return tx.$queryRaw(${sql}); }\n`)).toEqual([]);
    expect(structure(`${realClient}export function b() { return prisma.$executeRaw(${sql}); }\n`)).toEqual([]);
  });

  it('fails an arbitrary receiver that only carries the method name', () => {
    expect(structure(`export function a(relay) { return relay.$queryRaw(${sql}); }\n`).join('\n')).toMatch(
      /Prisma\.sql/,
    );
    expect(
      structure('export function b(relay) { return relay.$executeRaw(Prisma.join([1, 2])); }\n').join('\n'),
    ).toMatch(/Prisma\.join/);
    expect(
      structure("export function c(relay) { return relay.$queryRaw(Prisma.raw('SELECT 1')); }\n").join('\n'),
    ).toMatch(/Prisma\.raw/);
  });
});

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

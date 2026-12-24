/**
 * snapshot-horse-appearance (Equoria-8xxnf.43).
 *
 * Proves, on the real test database with no mocks:
 *   - an unchanged horse compares clean, and every changed coat field, parent
 *     and missing horse is named, by id and field only;
 *   - a restore puts back the coat of the named horses and nothing else: a horse
 *     sold, renamed and bred since keeps its owner, name and foal;
 *   - a restore writes nothing at all when one named horse must not get its old
 *     coat back, when a write fails, or without `--apply` and the database name;
 *   - a snapshot never lands inside a repository, ignored by git or not, and a
 *     cut-off or edited one is refused;
 *   - a horse that the nightly pass made a mare or a stallion is still the same horse;
 *   - the wrong database and the wrong snapshot never end as a success.
 * Every run is scoped to the horses this file creates.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  compareHorseAppearance,
  needsAttention,
  parseCommand,
  restoreHorseAppearance,
  safeSnapshotPath,
  snapshotHorseAppearance,
} from './snapshot-horse-appearance.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { processHorseBirthdays } from '../utils/horseAgingSystem.mjs';
import { createStarterHorseForNewUser } from '../modules/auth/services/onboardingService.mjs';
import { claimHorseOwnershipTx } from '../modules/horses/services/horseOwnershipService.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../__tests__/helpers/rowLockBarrier.mjs';

const stamp = `coatSnapshot${randomBytes(5).toString('hex')}`;
const scriptPath = fileURLToPath(new URL('./snapshot-horse-appearance.mjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const databaseName = decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1));
const folder = mkdtempSync(path.join(tmpdir(), 'equoria-coat-snapshot-'));
const horseIds = [];
const userIds = [];
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const quiet = () => {};
let fileNumber = 0;

const newFile = () => path.join(folder, `snapshot${++fileNumber}.jsonl`);

async function saveHorse(label, extra = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${stamp}${label}`,
      sex: 'Mare',
      age: 5,
      imageUrl: `/images/${label}.webp`,
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse.id;
}

async function saveUser(label, settings = { completedOnboarding: true }) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `coat-${label}-${suffix}@test.invalid`,
      username: `coat${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Coat',
      lastName: 'Snapshot',
      emailVerified: true,
      settings,
    },
  });
  userIds.push(user.id);
  return user;
}

/** A snapshot file's text with a checksum that fits, for a file that is wrong in another way. */
function sealed({ checksum: _old, ...header }, lines) {
  const checksum = createHash('sha256')
    .update(`${[JSON.stringify(header), ...lines].join('\n')}\n`)
    .digest('hex');
  return `${[JSON.stringify({ ...header, checksum }), ...lines].join('\n')}\n`;
}

const rowOf = id => prisma.horse.findUnique({ where: { id } });
/** Changes the fields given; a field left out stays as it is. */
const setHorse = (id, changes) =>
  prisma.horse.update({
    where: { id },
    data: {
      name: changes.name,
      sex: changes.sex,
      breedId: changes.breedId,
      sireId: changes.sireId,
      damId: changes.damId,
      imageUrl: changes.imageUrl,
      phenotype: changes.phenotype,
      colorGenotype: changes.colorGenotype,
      appearanceGenome: changes.appearanceGenome,
      appearanceTendencies: changes.appearanceTendencies,
      lastBredDate: changes.lastBredDate,
      dateOfBirth: changes.dateOfBirth,
    },
  });
/** The game's own change of owner, as a sale does it. */
const sell = (client, horseId, buyer) =>
  claimHorseOwnershipTx(client, { horseId, fromUserId: null, toUserId: buyer.id });
const coatOf = ({ phenotype, colorGenotype, imageUrl }) => ({ phenotype, colorGenotype, imageUrl });
const damagedCoat = {
  phenotype: { colorName: 'damagedName' },
  colorGenotype: { damagedGene: 'x/x' },
  imageUrl: '/images/damaged.webp',
};

async function snapshotOf(ids) {
  const file = newFile();
  await snapshotHorseAppearance({ file, horseIds: ids, log: quiet });
  return file;
}
const compare = (file, ids, options = {}) => compareHorseAppearance({ file, horseIds: ids, log: quiet, ...options });
const restore = (file, ids, options = {}) => restoreHorseAppearance({ file, ids, log: quiet, ...options });

async function command(...args) {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [scriptPath, ...args]);
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    return { code: error.code, output: `${error.stdout}${error.stderr}` };
  }
}

afterAll(async () => {
  cleanup.add(
    () =>
      prisma.horse.updateMany({
        where: { id: { in: horseIds } },
        data: { sireId: null, damId: null },
      }),
    'parents',
  );
  cleanup.add(
    () =>
      prisma.horse.deleteMany({
        where: { OR: [{ id: { in: horseIds } }, { userId: { in: userIds } }] },
      }),
    'horses',
  );
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => rmSync(folder, { recursive: true, force: true }), 'folder');
  await cleanup.run();
  await prisma.$disconnect();
}, 60000);

describe('comparing with a snapshot', () => {
  let mare;
  let stallion;
  let foal;
  let file;
  let before;
  const ids = () => [mare, stallion, foal];

  beforeAll(async () => {
    mare = await saveHorse('compareMare');
    stallion = await saveHorse('compareStallion', { sex: 'Stallion' });
    foal = await saveHorse('compareFoal', { sireId: stallion, damId: mare });
    before = await rowOf(foal);
    file = await snapshotOf(ids());
  }, 60000);

  beforeEach(async () => {
    const { phenotype, colorGenotype, imageUrl, sireId, damId, sex } = before;
    await setHorse(foal, { phenotype, colorGenotype, imageUrl, sireId, damId, sex });
  });

  it('finds nothing in an unchanged herd', async () => {
    const summary = await compare(file, ids());
    expect(summary).toMatchObject({
      database: databaseName,
      snapshotDatabase: databaseName,
      snapshotHorses: 3,
      horses: 3,
      different: [],
      missingIds: [],
      allowed: [],
      starterChosenSinceIds: [],
      bornSinceIds: [],
    });
    expect(needsAttention(summary)).toBe(false);
  });

  it('does not care about the order of the keys in the file', async () => {
    const [header, ...lines] = readFileSync(file, 'utf8').trimEnd().split('\n');
    const reversed = lines.map(line => {
      const horse = JSON.parse(line);
      const phenotype = Object.fromEntries(Object.entries(JSON.parse(horse.phenotype)).reverse());
      expect(JSON.stringify(phenotype)).not.toBe(horse.phenotype);
      return JSON.stringify({ ...horse, phenotype: JSON.stringify(phenotype) });
    });
    const reordered = newFile();
    writeFileSync(reordered, sealed(JSON.parse(header), reversed));
    expect((await compare(reordered, ids())).different).toEqual([]);
  });

  it.each([
    ['phenotype', () => damagedCoat.phenotype],
    ['colorGenotype', () => damagedCoat.colorGenotype],
    ['imageUrl', () => damagedCoat.imageUrl],
    ['imageUrl', () => null],
    ['sireId', () => null],
    ['damId', () => null],
    ['sex', () => 'Stallion'],
  ])('names a changed %s', async (field, value) => {
    await setHorse(foal, { [field]: value() });
    const summary = await compare(file, ids());
    expect(summary.different).toEqual([{ id: foal, fields: [field] }]);
    expect(needsAttention(summary)).toBe(true);
  });

  it('tells a missing coat from a stored JSON null', async () => {
    await prisma.$executeRaw`UPDATE horses SET phenotype = 'null'::jsonb WHERE id = ${foal}`;
    const nullFile = await snapshotOf([foal]);
    await prisma.$executeRaw`UPDATE horses SET phenotype = NULL WHERE id = ${foal}`;
    expect((await compare(nullFile, [foal])).different).toEqual([{ id: foal, fields: ['phenotype'] }]);
  });

  it('reports a horse that is gone, and does not fail for one born since', async () => {
    const gone = await saveHorse('compareGone');
    const withGone = await snapshotOf([...ids(), gone]);
    await prisma.horse.delete({ where: { id: gone } });
    const newborn = await saveHorse('compareNewborn', { sireId: stallion, damId: mare });

    const missing = await compare(withGone, [...ids(), gone]);
    expect(missing.missingIds).toEqual([gone]);
    expect(needsAttention(missing)).toBe(true);
    expect(needsAttention(await compare(withGone, [...ids(), gone], { allowIds: [gone] }))).toBe(true);

    const born = await compare(file, [...ids(), newborn]);
    expect(born.bornSinceIds).toEqual([newborn]);
    expect(needsAttention(born)).toBe(false);
  });

  it('excuses only the shown coat and picture, and only for the horses allowed', async () => {
    await setHorse(foal, { phenotype: damagedCoat.phenotype, imageUrl: damagedCoat.imageUrl });
    const allowed = await compare(file, ids(), { allowIds: [foal] });
    expect(allowed.allowed).toEqual([{ id: foal, fields: ['phenotype', 'imageUrl'] }]);
    expect(needsAttention(allowed)).toBe(false);
    expect(needsAttention(await compare(file, ids(), { allowIds: [mare] }))).toBe(true);

    await setHorse(foal, { colorGenotype: damagedCoat.colorGenotype, sireId: null });
    const gene = await compare(file, ids(), { allowIds: [foal] });
    expect(gene.different).toEqual([{ id: foal, fields: ['colorGenotype', 'sireId'] }]);
    expect(needsAttention(gene)).toBe(true);
  });

  it('compares the hidden records only when asked', async () => {
    await setHorse(foal, { appearanceGenome: { made: 'up' }, appearanceTendencies: { made: 'up' } });
    expect((await compare(file, ids())).different).toEqual([]);
    expect((await compare(file, ids(), { compareHidden: true })).different).toEqual([
      { id: foal, fields: ['appearanceGenome', 'appearanceTendencies'] },
    ]);
  });
});

describe('a horse that had a birthday since', () => {
  const agedTonight = [
    ['filly', 'Filly', 3, 'Mare'],
    ['colt', 'Colt', 3, 'Stallion'],
    ['horse that retires', 'Mare', 21, 'Mare'],
  ];

  it.each(agedTonight)('is the same horse: a %s', async (_label, sex, age, sexAfter) => {
    const id = await saveHorse(`aged${sex}${age}`, {
      sex,
      age: age - 1,
      dateOfBirth: birthDateForAge(age),
    });
    const before = await rowOf(id);
    const file = await snapshotOf([id]);

    await processHorseBirthdays({ horseIds: [id] });
    expect(await rowOf(id)).toMatchObject({ sex: sexAfter, age });
    const summary = await compare(file, [id]);
    expect(summary.different).toEqual([]);
    expect(needsAttention(summary)).toBe(false);

    await setHorse(id, damagedCoat);
    expect(await restore(file, [id], { apply: true })).toMatchObject({ written: 1, blocked: [] });
    expect(await rowOf(id)).toMatchObject({ ...coatOf(before), sex: sexAfter, age });
  });

  it('is the same horse when staff made it younger again', async () => {
    const id = await saveHorse('younger', { age: 3, dateOfBirth: birthDateForAge(3) });
    const file = await snapshotOf([id]);
    await setHorse(id, { dateOfBirth: birthDateForAge(2) });
    await processHorseBirthdays({ horseIds: [id] });
    expect((await rowOf(id)).sex).toBe('Filly');
    expect((await compare(file, [id])).different).toEqual([]);
  });

  it.each([
    ['Mare', 'Colt'],
    ['Filly', 'Stallion'],
    ['Colt', 'Mare'],
  ])('is not the same horse when a %s became a %s', async (sex, other) => {
    const id = await saveHorse(`swapped${sex}`, { sex });
    const file = await snapshotOf([id]);
    await setHorse(id, { ...damagedCoat, sex: other });
    expect((await compare(file, [id])).different[0].fields).toContain('sex');
    const summary = await restore(file, [id], { apply: true });
    expect(summary.blocked).toEqual([{ id, reason: 'notTheSameHorse', fields: ['sex'] }]);
    expect(coatOf(await rowOf(id))).toEqual(damagedCoat);
  });
});

describe('a starter horse whose player has not chosen a breed yet', () => {
  const pendingSettings = { completedOnboarding: false, onboardingStep: 0 };

  async function newPlayer(label) {
    const user = await saveUser(label, pendingSettings);
    await createStarterHorseForNewUser(user);
    const { id } = await prisma.horse.findFirst({ where: { userId: user.id } });
    return { user, id, file: await snapshotOf([id]) };
  }

  it('is listed apart once chosen through the real step, and never gets its old coat back', async () => {
    const { user, id, file } = await newPlayer('chosen');
    const breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
    const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    const origin = 'http://localhost:3000';
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/auth/advance-onboarding')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseName: 'Coat Snapshot', breedId: breed.id, gender: 'Stallion' });
    expect(res.status).toBe(200);

    const summary = await compare(file, [id]);
    expect(summary).toMatchObject({ starterChosenSinceIds: [id], different: [] });
    expect(needsAttention(summary)).toBe(false);

    const chosen = await rowOf(id);
    const refused = await restore(file, [id], { apply: true });
    expect(refused).toMatchObject({
      stoppedBeforeWriting: true,
      written: 0,
      blocked: [{ id, reason: 'starterChosenSince' }],
    });
    expect(needsAttention(refused)).toBe(true);
    expect(await rowOf(id)).toEqual(chosen);
  });

  it('is damage like any other while the player still has not chosen', async () => {
    const { id, file } = await newPlayer('waiting');
    await setHorse(id, damagedCoat);
    const summary = await compare(file, [id]);
    expect(summary.starterChosenSinceIds).toEqual([]);
    expect(summary.different).toEqual([{ id, fields: ['phenotype', 'colorGenotype', 'imageUrl'] }]);
  });

  it('does not excuse a changed parent', async () => {
    const { user, id, file } = await newPlayer('parent');
    const sireId = await saveHorse('strangeSire', { sex: 'Stallion' });
    await setHorse(id, { sireId });
    await prisma.user.update({
      where: { id: user.id },
      data: { settings: { completedOnboarding: false, onboardingStep: 1 } },
    });
    expect((await compare(file, [id])).different).toEqual([{ id, fields: ['sireId'] }]);
  });
});

describe('restoring named horses', () => {
  let first;
  let second;
  let third;
  let file;
  let before;
  const ids = () => [first, second, third];

  beforeEach(async () => {
    first = await saveHorse('restoreFirst');
    second = await saveHorse('restoreSecond');
    third = await saveHorse('restoreThird');
    file = await snapshotOf(ids());
    before = new Map();
    for (const id of ids()) {
      before.set(id, await rowOf(id));
      await setHorse(id, damagedCoat);
    }
  }, 60000);

  it('shows in a dry run what it would do, and writes nothing', async () => {
    const summary = await restore(file, [first]);
    expect(summary).toMatchObject({
      mode: 'dryRun',
      toWrite: [{ id: first, fields: ['phenotype', 'colorGenotype', 'imageUrl'] }],
      written: 0,
    });
    expect(coatOf(await rowOf(first))).toEqual(damagedCoat);
  });

  it('puts back only the coat, only of the named horse, and keeps a sale, a new name and a foal', async () => {
    const buyer = await saveUser('buyer');
    await setHorse(first, {
      name: `${stamp}Renamed`,
      lastBredDate: new Date('2026-12-20'),
      appearanceTendencies: { made: 'up' },
    });
    expect(await sell(prisma, first, buyer)).toBe(1);
    const foal = await saveHorse('restoreFoal', { damId: first });
    const sold = await rowOf(first);
    const foalBefore = await rowOf(foal);

    const summary = await restore(file, [first], { apply: true });
    expect(summary).toMatchObject({
      mode: 'apply',
      written: 1,
      genesRestoredIds: [first],
      changedDuringRunIds: [],
      blocked: [],
      foalsBornSinceIds: [foal],
    });
    expect(needsAttention(summary)).toBe(false);
    expect(await rowOf(first)).toEqual({ ...sold, ...coatOf(before.get(first)) });
    expect(await rowOf(foal)).toEqual(foalBefore);
    expect(coatOf(await rowOf(second))).toEqual(damagedCoat);

    const again = await restore(file, [first], { apply: true });
    expect(again).toMatchObject({ toWrite: [], alreadyRestoredIds: [first], written: 0 });
  });

  it('takes a restore that would change nothing for the wrong snapshot, not for a success', async () => {
    const ofTheDamage = await snapshotOf(ids());
    for (const apply of [false, true]) {
      const summary = await restore(ofTheDamage, [first, second], { apply });
      expect(summary).toMatchObject({
        nothingToRestore: true,
        alreadyRestoredIds: [first, second],
        written: 0,
        snapshotDatabase: databaseName,
        snapshotHorses: 3,
      });
      expect(Date.parse(summary.snapshotTakenAt)).not.toBeNaN();
      expect(needsAttention(summary)).toBe(true);
    }
    expect(needsAttention(await compare(file, ids()))).toBe(true);

    // From the right file, a horse that is already back does not make the others a failure.
    await restore(file, [first], { apply: true });
    const rest = await restore(file, ids(), { apply: true });
    expect(rest).toMatchObject({ nothingToRestore: false, alreadyRestoredIds: [first], written: 2 });
    expect(needsAttention(rest)).toBe(false);
    expect(needsAttention(await compare(file, ids()))).toBe(false);
  });

  it('puts back an empty coat as empty', async () => {
    await prisma.$executeRaw`UPDATE horses SET phenotype = NULL, "imageUrl" = NULL WHERE id = ${second}`;
    const emptyFile = await snapshotOf([second]);
    await setHorse(second, damagedCoat);
    await restore(emptyFile, [second], { apply: true });
    const [row] = await prisma.$queryRaw`
      SELECT phenotype IS NULL AS "noCoat", "imageUrl" IS NULL AS "noPicture" FROM horses WHERE id = ${second}`;
    expect(row).toEqual({ noCoat: true, noPicture: true });
  });

  it.each([
    ['another sire', () => ({ sireId: third }), ['sireId']],
    ['another dam', () => ({ damId: third }), ['damId']],
    ['another sex', () => ({ sex: 'Stallion' }), ['sex']],
    ['no breed', () => ({ breedId: null }), ['breedId']],
  ])('writes nothing when one named horse has %s now', async (_label, change, fields) => {
    await setHorse(second, change());
    const summary = await restore(file, [first, second], { apply: true });
    expect(summary).toMatchObject({
      stoppedBeforeWriting: true,
      written: 0,
      blocked: [{ id: second, reason: 'notTheSameHorse', fields }],
    });
    expect(needsAttention(summary)).toBe(true);
    expect(coatOf(await rowOf(first))).toEqual(damagedCoat);
  });

  it('writes nothing when a named horse is not in the snapshot or no longer in the game', async () => {
    const later = await saveHorse('restoreLater');
    await prisma.horse.delete({ where: { id: third } });
    const summary = await restore(file, [first, third, later], { apply: true });
    expect(summary.blocked).toEqual([
      { id: third, reason: 'notInDatabase' },
      { id: later, reason: 'notInSnapshot' },
    ]);
    expect(summary.written).toBe(0);
    expect(coatOf(await rowOf(first))).toEqual(damagedCoat);
  });

  it('refuses no ids, and a snapshot of another database', async () => {
    await expect(restore(file, [], { apply: true })).rejects.toThrow(/name the horses/);
    await expect(restore(file, undefined, { apply: true })).rejects.toThrow(/name the horses/);
    const [header, ...rest] = readFileSync(file, 'utf8').trimEnd().split('\n');
    const other = newFile();
    writeFileSync(other, sealed({ ...JSON.parse(header), database: 'someOtherGame' }, rest));
    await expect(restore(other, [first], { apply: true })).rejects.toThrow(/someOtherGame/);
    expect(coatOf(await rowOf(first))).toEqual(damagedCoat);
  });

  it('compares with a snapshot of another database only when told that this one is a copy', async () => {
    const [header, ...rest] = readFileSync(file, 'utf8').trimEnd().split('\n');
    const other = newFile();
    writeFileSync(other, sealed({ ...JSON.parse(header), database: 'someOtherGame' }, rest));
    await expect(compare(other, ids())).rejects.toThrow(/someOtherGame/);
    const summary = await compare(other, ids(), { rehearsalCopy: true });
    expect(summary).toMatchObject({ rehearsalCopy: true, snapshotDatabase: 'someOtherGame' });
    expect(summary.different.map(horse => horse.id)).toEqual(ids());
    await expect(compare(file, ids(), { rehearsalCopy: true })).rejects.toThrow(/not a copy/);
  });

  it.each([
    ['phenotype', () => ({ colorName: 'changedDuringTheRun' })],
    ['colorGenotype', () => ({ changedDuringTheRun: 'x/x' })],
    ['imageUrl', () => '/images/changedDuringTheRun.webp'],
    ['breedId', () => null],
    ['sex', () => 'Stallion'],
    ['sireId', () => third],
    ['damId', () => third],
  ])('skips and lists a horse whose %s changes during the run', async (field, value) => {
    const barrier = await openRowLockBarrier(barrierClient, tx =>
      tx.horse.update({ where: { id: first }, data: { [field]: value() } }),
    );
    const running = restore(file, [first, second], { apply: true });
    try {
      await waitForBlockedSessions(prisma, barrier.pid, 1);
    } finally {
      await barrier.release();
    }
    const summary = await running;
    expect(summary).toMatchObject({ written: 1, changedDuringRunIds: [first] });
    expect(needsAttention(summary)).toBe(true);
    const row = await rowOf(first);
    expect(row[field]).toEqual(value());
    expect(coatOf(row)).toEqual({ ...damagedCoat, ...coatOf({ ...damagedCoat, [field]: value() }) });
    expect(coatOf(await rowOf(second))).toEqual(coatOf(before.get(second)));
  });

  it('keeps a sale that lands during the run', async () => {
    const buyer = await saveUser('lateBuyer');
    const barrier = await openRowLockBarrier(barrierClient, tx => sell(tx, first, buyer));
    const running = restore(file, [first], { apply: true });
    try {
      await waitForBlockedSessions(prisma, barrier.pid, 1);
    } finally {
      await barrier.release();
    }
    expect(await running).toMatchObject({ written: 1, changedDuringRunIds: [] });
    const row = await rowOf(first);
    expect(row.userId).toBe(buyer.id);
    expect(coatOf(row)).toEqual(coatOf(before.get(first)));
  });

  it('undoes every write when one fails', async () => {
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`SELECT id FROM horses WHERE id = ${second} FOR UPDATE`,
    );
    const running = restore(file, [first, second], { apply: true }).then(
      () => 'finished',
      () => 'failed',
    );
    try {
      await waitForBlockedSessions(prisma, barrier.pid, 1);
      const [pid] = await blockedSessionPids(prisma, barrier.pid);
      await prisma.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      expect(await running).toBe('failed');
    } finally {
      await barrier.release();
    }
    expect(coatOf(await rowOf(first))).toEqual(damagedCoat);
    expect(coatOf(await rowOf(second))).toEqual(damagedCoat);
  });
});

describe('the snapshot file', () => {
  let horse;
  beforeAll(async () => {
    horse = await saveHorse('fileHorse');
  }, 60000);

  it('is refused inside this repository, also where git ignores it', async () => {
    const ignored = path.join(repoRoot, 'node_modules');
    const gitIgnores = await promisify(execFile)('git', ['check-ignore', 'node_modules/x.jsonl'], {
      cwd: repoRoot,
    }).then(
      () => true,
      () => false,
    );
    expect(gitIgnores).toBe(true);
    for (const place of [repoRoot, path.join(repoRoot, 'backend', 'scripts'), ignored]) {
      const file = path.join(place, `${stamp}.jsonl`);
      await expect(snapshotHorseAppearance({ file, horseIds: [horse], log: quiet })).rejects.toThrow(
        /outside every repository/,
      );
      expect(readdirSync(place).filter(name => name.startsWith(stamp))).toEqual([]);
    }
  });

  it.each([
    ['a checkout', where => mkdirSync(path.join(where, '.git'))],
    ['a worktree', where => writeFileSync(path.join(where, '.git'), 'gitdir: elsewhere\n')],
  ])('is refused anywhere inside %s', async (_label, mark) => {
    const other = mkdtempSync(path.join(folder, 'checkout-'));
    mark(other);
    const deep = path.join(other, 'a', 'b');
    mkdirSync(deep, { recursive: true });
    expect(() => safeSnapshotPath(path.join(deep, 'x.jsonl'))).toThrow(/outside every repository/);
  });

  it('is refused inside the program folder where there is no git at all, as on the server', () => {
    const server = mkdtempSync(path.join(folder, 'server-'));
    mkdirSync(path.join(server, 'backend'));
    for (const place of [server, path.join(server, 'backend')]) {
      expect(() => safeSnapshotPath(path.join(place, 'x.jsonl'), server)).toThrow(/outside every repository/);
    }
    expect(path.basename(safeSnapshotPath(path.join(folder, 'x.jsonl'), server))).toBe('x.jsonl');
  });

  it('is never written over an existing file, and leaves no partial file behind', async () => {
    const file = newFile();
    writeFileSync(file, 'keep me');
    await expect(snapshotHorseAppearance({ file, horseIds: [horse], log: quiet })).rejects.toThrow(/already exists/);
    expect(readFileSync(file, 'utf8')).toBe('keep me');
    await snapshotOf([horse]);
    expect(readdirSync(folder).filter(name => name.endsWith('.partial'))).toEqual([]);
  });

  it('says what it holds in its first line, and is refused when cut off', async () => {
    const other = await saveHorse('fileOther');
    const file = await snapshotOf([horse, other]);
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
    const header = JSON.parse(lines[0]);
    expect(header).toMatchObject({ database: databaseName, horseCount: 2 });
    expect(Date.parse(header.takenAt)).not.toBeNaN();

    const damaged = [
      lines.slice(0, 2).join('\n'),
      lines.join('\n').slice(0, -20),
      [lines[0], lines[1], lines[1]].join('\n'),
      lines.slice(1).join('\n'),
      '',
      // Edited: a value, the date, the checksum itself.
      lines.join('\n').replace('fileHorse.webp', 'otherHorse.webp'),
      lines.join('\n').replace(header.takenAt, '2026-01-01T00:00:00.000Z'),
      [JSON.stringify({ ...header, checksum: undefined }), ...lines.slice(1)].join('\n'),
      // Written wrong from the start: the checksum fits.
      sealed(header, lines.slice(1, 2)),
      sealed(header, [lines[1], lines[1]]),
      sealed({ ...header, kind: 'somethingElse' }, lines.slice(1)),
    ];
    expect(new Set([lines.join('\n'), ...damaged]).size).toBe(damaged.length + 1);
    for (const text of damaged) {
      const broken = newFile();
      writeFileSync(broken, text);
      await expect(compare(broken, [horse])).rejects.toThrow(/^Refusing: /);
      await expect(restore(broken, [horse], { apply: true })).rejects.toThrow(/^Refusing: /);
    }
  });
});

describe('the command', () => {
  it.each([
    [[]],
    [['--snapshot']],
    [['--snapshot=']],
    [['--snapshot=a', '--compare=b']],
    [['--snapshot=a', '--apply']],
    [['--compare=a', '--apply']],
    [['--compare=a', '--allowed-ids=1']],
    [['--compare=a', '--allow-ids=1,,2']],
    [['--restore=a', '--ids=all']],
    [['--restore=a', '--ids=0']],
    [['--restore=a', '--ids=2147483648']],
    [['--restore=a', '--ids=1', '--ids=2']],
    [['--restore=a', '--ids=1', '--apply=yes']],
    [['--restore=a', '--ids=1', '--hidden']],
    [['--restore=a', '--ids=1', '--rehearsal-copy']],
    [['--compare=a', '--rehearsal-copy=yes']],
    [['--restore=a', 'extra']],
  ])('refuses %j', argv => {
    expect(() => parseCommand(argv)).toThrow(/^Refusing: /);
  });

  it('reads its options', () => {
    expect(parseCommand(['--compare=a.jsonl', '--allow-ids=1,22', '--hidden', '--rehearsal-copy'])).toEqual({
      mode: 'compare',
      file: 'a.jsonl',
      ids: [],
      allowIds: [1, 22],
      compareHidden: true,
      rehearsalCopy: true,
    });
  });

  it('takes, compares and restores, and writes only with the right database name', async () => {
    const id = await saveHorse('commandHorse', { phenotype: { colorName: 'secretColorName' } });
    const file = newFile();
    const taken = await command(`--snapshot=${file}`);
    expect(taken).toMatchObject({ code: 0 });
    expect(existsSync(file)).toBe(true);
    await setHorse(id, damagedCoat);

    const compared = await command(`--compare=${file}`);
    expect(compared.code).toBe(1);
    expect(compared.output).toContain(`"id": ${id}`);

    const noIds = await command(`--restore=${file}`, '--apply', `--confirm-database=${databaseName}`);
    expect(noIds.code).toBe(1);
    expect(noIds.output).toMatch(/name the horses/);

    const outputs = [taken, compared, noIds];
    for (const args of [['--apply'], ['--apply', '--confirm-database=someOtherGame']]) {
      const refused = await command(`--restore=${file}`, `--ids=${id}`, ...args);
      expect(refused.code).toBe(1);
      expect(refused.output).toMatch(/Refusing --apply/);
      outputs.push(refused);
    }
    outputs.push(await command(`--restore=${file}`, `--ids=${id}`));
    expect((await rowOf(id)).phenotype).toEqual(damagedCoat.phenotype);

    const restored = await command(`--restore=${file}`, `--ids=${id}`, '--apply', `--confirm-database=${databaseName}`);
    expect(restored.code).toBe(0);
    expect((await rowOf(id)).phenotype).toEqual({ colorName: 'secretColorName' });
    outputs.push(restored);

    const again = await command(`--restore=${file}`, `--ids=${id}`);
    expect(again.code).toBe(1);
    expect(again.output).toMatch(/nothing to put back/i);
    outputs.push(again);

    const { password, host } = new URL(process.env.DATABASE_URL);
    for (const { output } of outputs) {
      expect(output).toContain(`Database "${databaseName}" on host ${host}.`);
    }
    for (const { output } of outputs) {
      expect(output).not.toMatch(/secretColorName|damagedName|damagedGene/);
      if (password) {
        expect(output.includes(`:${decodeURIComponent(password)}@`)).toBe(false);
      }
    }
  }, 60000);
});

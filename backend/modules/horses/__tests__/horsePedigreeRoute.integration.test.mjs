/**
 * GET /api/v1/horses/:id/pedigree (Equoria-kvaii).
 *
 * Owner ruling BF-05-06 (2026-12-04): horse pages are public and read-only for
 * every player, and the Pedigree tab is a five-generation Royal Studbook: the
 * horse and up to 62 ancestors (parents through great-great-great-
 * grandparents), each linking to that horse's own page. So the read is open to
 * any signed-in player, not only the owner.
 *
 * Each horse in the tree carries public facts only: name, sex, breed, coat
 * colour name and shade (the phenotype; never the genotype, "genetics only by
 * vet"), birth date, portrait, and its real honors (conformation title and
 * Hall of Fame induction). No owner, no stats, no traits.
 *
 * Real DB, real Express app, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import config from '../../../config/config.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const PREFIX = 'TestFixture-kvaii';
const createdUserIds = [];
// Created oldest ancestor first; deleted newest first (parents are Restrict).
const createdHorseIds = [];
const cleanup = createCleanupTracker();

let ownerToken;
let visitorToken;
let roundId;
const h = {};

async function makeUser(suffix) {
  const tag = randomBytes(4).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${suffix}-${tag}`,
      email: `${PREFIX}-${suffix}-${tag}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Pedigree',
      lastName: suffix,
      money: 0,
    },
  });
  createdUserIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function makeHorse(userId, label, extra = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-${label}-${randomBytes(3).toString('hex')}`,
      sex: 'Stallion',
      dateOfBirth: new Date('2010-04-01'),
      age: 16,
      userId,
      healthStatus: 'healthy',
      ...extra,
    }),
  });
  createdHorseIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  cleanup.add(async () => {
    for (const id of [...createdHorseIds].reverse()) {
      await prisma.horse.deleteMany({ where: { id } });
    }
  }, 'pedigree horses');
  cleanup.add(
    () => (roundId ? prisma.hallOfFameRound.deleteMany({ where: { id: roundId } }) : null),
    'hall of fame round',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'users');

  const { user: owner, token } = await makeUser('owner');
  const { user: breeder, token: breederToken } = await makeUser('breeder');
  ownerToken = token;
  visitorToken = breederToken;

  // A straight sire line six generations above the subject; the sixth is
  // beyond the studbook and must not be sent.
  h.sixth = await makeHorse(breeder.id, 'sixth');
  h.fifth = await makeHorse(breeder.id, 'fifth', { sireId: h.sixth.id });
  h.fourth = await makeHorse(breeder.id, 'fourth', { sireId: h.fifth.id });
  h.third = await makeHorse(breeder.id, 'third', { sireId: h.fourth.id });
  // The grandsire on both sides (a line-bred pedigree), titled and inducted.
  h.grandsire = await makeHorse(breeder.id, 'grandsire', {
    sireId: h.third.id,
    currentTitle: 'Champion',
    titlePoints: 120,
  });
  h.sire = await makeHorse(breeder.id, 'sire', { sireId: h.grandsire.id });
  h.dam = await makeHorse(breeder.id, 'dam', {
    sex: 'Mare',
    sireId: h.grandsire.id,
    epigeneticModifiers: { positive: [], negative: [], hidden: ['kvaiiSecretTrait'] },
  });
  h.subject = await makeHorse(owner.id, 'subject', {
    sex: 'Colt',
    dateOfBirth: new Date('2024-05-02'),
    age: 2,
    sireId: h.sire.id,
    damId: h.dam.id,
  });

  const round = await prisma.hallOfFameRound.create({
    data: {
      startsAt: new Date('2026-01-04T05:00:00Z'),
      endsAt: new Date('2026-01-11T05:00:00Z'),
      closedAt: new Date('2026-01-11T05:00:00Z'),
    },
  });
  roundId = round.id;
  await prisma.hallOfFameInduction.create({
    data: { horseId: h.grandsire.id, roundId, inductedAt: new Date('2026-01-11T05:00:00Z') },
  });
}, 60000);

afterAll(() => cleanup.run(), 30000);

const getPedigree = (horseId, token) => {
  const req = request(app).get(`/api/v1/horses/${horseId}/pedigree`).set('Origin', 'http://localhost:3000');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

// Old contract: these fields without whitePattern. New (owner ruling Q-DESK-1088 A,
// 2026-12-23, Equoria-mxjkz): the word for a white pattern that shows on the coat, too.
const nodeKeys = [
  'breed',
  'colorName',
  'dam',
  'dateOfBirth',
  'hallOfFame',
  'id',
  'imageUrl',
  'name',
  'sex',
  'shade',
  'sire',
  'title',
  'whitePattern',
];

/** Every horse in the tree, depth first. */
function nodesOf(node) {
  if (!node) {
    return [];
  }
  return [node, ...nodesOf(node.sire), ...nodesOf(node.dam)];
}

describe('GET /api/v1/horses/:id/pedigree (Equoria-kvaii, owner ruling BF-05-06)', () => {
  it('answers the horse with its ancestors as a sire/dam tree', async () => {
    const res = await getPedigree(h.subject.id, ownerToken);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const tree = res.body.data;
    expect(tree.id).toBe(h.subject.id);
    expect(tree.name).toBe(h.subject.name);
    expect(tree.sex).toBe('Colt');
    expect(tree.sire.id).toBe(h.sire.id);
    expect(tree.dam.id).toBe(h.dam.id);
    expect(tree.sire.sire.id).toBe(h.grandsire.id);
    // An unrecorded parent is null, not a made-up horse.
    expect(tree.sire.dam).toBeNull();
  });

  it('places a line-bred ancestor in every slot it fills', async () => {
    const tree = (await getPedigree(h.subject.id, ownerToken)).body.data;

    expect(tree.sire.sire.id).toBe(h.grandsire.id);
    expect(tree.dam.sire.id).toBe(h.grandsire.id);
    expect(tree.dam.sire.sire.id).toBe(h.third.id);
  });

  it('reaches five generations of ancestors and stops there', async () => {
    const res = await getPedigree(h.subject.id, ownerToken);
    const tree = res.body.data;

    const fifth = tree.sire.sire.sire.sire.sire;
    expect(fifth.id).toBe(h.fifth.id);
    expect(fifth.sire).toBeNull();
    expect(fifth.dam).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain(h.sixth.name);
    // Five ancestor generations at most: 2 + 4 + 8 + 16 + 32.
    expect(nodesOf(tree).length).toBeLessThanOrEqual(63);
  });

  it('carries public facts only: colour name, never the genotype, owner or traits', async () => {
    const res = await getPedigree(h.subject.id, ownerToken);

    for (const node of nodesOf(res.body.data)) {
      expect(Object.keys(node).sort()).toEqual(nodeKeys);
    }
    expect(res.body.data.colorName).toBe(h.subject.phenotype.colorName);
    const body = JSON.stringify(res.body);
    for (const locus of Object.keys(h.subject.colorGenotype)) {
      expect(body).not.toContain(locus);
    }
    expect(body).not.toContain('kvaiiSecretTrait');
    expect(body).not.toContain('userId');
    expect(body).not.toContain(`${PREFIX}-owner`);
  });

  it('marks real honors: the conformation title and Hall of Fame induction', async () => {
    const tree = (await getPedigree(h.subject.id, ownerToken)).body.data;

    expect(tree.sire.sire.title).toBe('Champion');
    expect(tree.sire.sire.hallOfFame).toBe(true);
    expect(tree.title).toBeNull();
    expect(tree.hallOfFame).toBe(false);
  });

  it("opens another player's horse too: horse pages are public", async () => {
    const res = await getPedigree(h.subject.id, visitorToken);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(h.subject.id);
    expect(res.body.data.dam.id).toBe(h.dam.id);
  });

  it('answers 404 for a horse that does not exist', async () => {
    const res = await getPedigree(2147483000, ownerToken);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body).not.toHaveProperty('data');
  });

  it('refuses an id that is not a number', async () => {
    const res = await getPedigree('abc', ownerToken);

    expect(res.status).toBe(400);
  });

  it('refuses an anonymous caller', async () => {
    const res = await getPedigree(h.subject.id, null);

    expect(res.status).toBe(401);
  });
});

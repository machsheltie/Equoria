/**
 * GET /api/v1/horses/:id/birth-card (read) and POST /api/v1/horses/:id/birth-card/dismiss
 * (write) — the birth card of a new foal
 * (Equoria-c72yq, owner ruling Q-DESK-858 A).
 *
 * Real Express app, real database, no mocks. The card shows once per foal per
 * owner: portrait, sex, coat and markings, both parents and any trait shown at
 * birth. No odds, no genotype, no hidden trait.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';

const ORIGIN = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-c72yq';
const cleanup = createCleanupTracker();
const createdUserIds = [];
const createdHorseIds = [];

let owner;
let ownerAuth;
let other;
let otherAuth;
let breed;
let sire;
let dam;

async function makeUser(label) {
  const tag = randomBytes(4).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${label}-${tag}`,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Card',
      lastName: label,
      money: 0,
    },
  });
  createdUserIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return { user, auth: { token, csrf } };
}

async function makeHorse(userId, name, extra = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), 0),
      age: 0,
      breedId: breed.id,
      userId,
      ...extra,
    }),
  });
  createdHorseIds.push(horse.id);
  return horse;
}

function authed(req, { token, csrf }) {
  return req
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Content-Type', 'application/json')
    .send({});
}

// Read: the card while it is undismissed. Writes nothing.
function readCard(horseId, auth) {
  return authed(request(app).get(`/api/v1/horses/${horseId}/birth-card`), auth);
}

// Write: the player dismissed the card (Continue, Escape or Back).
function dismissCard(horseId, auth) {
  return authed(request(app).post(`/api/v1/horses/${horseId}/birth-card/dismiss`), auth);
}

const markerCount = horseId =>
  prisma.$queryRaw`SELECT COUNT(*)::int AS n FROM "horse_birth_card_seen" WHERE "horseId" = ${horseId}`.then(
    rows => rows[0].n,
  );

beforeAll(async () => {
  cleanup.add(
    () =>
      prisma.horse.updateMany({
        where: { id: { in: createdHorseIds } },
        data: { sireId: null, damId: null },
      }),
    'detachParentage',
  );
  // The marker rows go with their horses (cascade); deleting by id is the scoped cleanup.
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: createdHorseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'users');

  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'birth-card suite breed' },
  });
  ({ user: owner, auth: ownerAuth } = await makeUser('owner'));
  ({ user: other, auth: otherAuth } = await makeUser('other'));
  const adultBirth = gameCalendarDate(new Date(), -5 * 7);
  sire = await makeHorse(owner.id, `${fixturePrefix}-Sire`, {
    sex: 'Stallion',
    dateOfBirth: adultBirth,
    age: 5,
  });
  dam = await makeHorse(owner.id, `${fixturePrefix}-Dam`, { dateOfBirth: adultBirth, age: 5 });
}, 120000);

afterAll(async () => {
  await cleanup.run();
}, 120000);

describe('birth card read and dismiss', () => {
  it('shows the card once with exactly the five listed items, and never again', async () => {
    // Equoria-8om7v: this fixture used to nest the markings under
    // phenotype.markings, and the card was specified to send that object. No
    // writer stores that shape: foaling and horse creation put faceMarking,
    // legMarkings, advancedMarkings and modifiers directly on phenotype, so a
    // real foal's card showed no markings. The fixture now has the real shape.
    const colour = fixtureColor();
    const markings = {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'sock' },
      advancedMarkings: colour.phenotype.advancedMarkings,
      modifiers: colour.phenotype.modifiers,
    };
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal1`, {
      phenotype: { ...colour.phenotype, ...markings },
      sireId: sire.id,
      damId: dam.id,
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: [] },
    });

    const first = await readCard(foal.id, ownerAuth);
    expect(first.status).toBe(200);
    const { card } = first.body.data;
    expect(Object.keys(card).sort()).toEqual(
      // Q-DESK-1088 A (Equoria-lzj11): the card names the coat as the horse page does,
      // so it also carries the shade and the white pattern that shows.
      ['colorName', 'dam', 'imageUrl', 'markings', 'sex', 'shade', 'sire', 'traits', 'whitePattern'].sort(),
    );
    expect(card.sex).toBe('Mare');
    expect(card.imageUrl).toBe(foal.imageUrl);
    expect(card.colorName).toBe(foal.phenotype.colorName);
    expect(card.markings).toEqual(markings);
    expect(card.sire).toEqual({ name: sire.name });
    expect(card.dam).toEqual({ name: dam.name });
    expect(card.traits).toEqual([{ name: 'Brave' }]);
    // Reading does not mark it seen.
    expect(await markerCount(foal.id)).toBe(0);

    const dismissed = await dismissCard(foal.id, ownerAuth);
    expect(dismissed.status).toBe(200);
    expect(dismissed.body.data).toEqual({ dismissed: true });
    expect(await markerCount(foal.id)).toBe(1);

    const again = await readCard(foal.id, ownerAuth);
    expect(again.status).toBe(200);
    expect(again.body.data).toEqual({ card: null });
    expect(await markerCount(foal.id)).toBe(1);
  });

  // A chestnut foal whose genes are given: what shows is the server's word, never the genes.
  const chestnutFoal = (name, genes, flags) =>
    makeHorse(owner.id, `${fixturePrefix}-${name}`, {
      colorGenotype: { E_Extension: 'e/e', ...genes },
      phenotype: { colorName: 'Chestnut', shade: 'dark', ...flags },
    });
  const noGene = /colorGenotype|genotype|E_Extension|SB1_Sabino1|O_FrameOvero|e\/e|O\/n|SB1\/n|hasSabino|hasFrameOvero/;

  it('names the shade and a white pattern that shows, and sends no gene', async () => {
    const foal = await chestnutFoal('Sabino', { SB1_Sabino1: 'SB1/n' }, { hasSabino: true });
    const res = await readCard(foal.id, ownerAuth);
    expect(res.status).toBe(200);
    expect(res.body.data.card).toMatchObject({
      colorName: 'Chestnut',
      shade: 'dark',
      whitePattern: 'Sabino',
    });
    expect(JSON.stringify(res.body)).not.toMatch(noGene);
  });

  it('never hints at a pattern that is carried but does not show', async () => {
    const carried = await chestnutFoal('Frame', { O_FrameOvero: 'O/n' }, { hasFrameOvero: true });
    const plain = await chestnutFoal('Plain', {}, {});
    const carriedRes = await readCard(carried.id, ownerAuth);
    const plainRes = await readCard(plain.id, ownerAuth);
    expect(carriedRes.body.data.card.whitePattern).toBeNull();
    expect(JSON.stringify(carriedRes.body)).not.toMatch(noGene);
    // The two cards read the same: nothing tells a carrier from a plain foal.
    const { imageUrl: _a, ...carriedCard } = carriedRes.body.data.card;
    const { imageUrl: _b, ...plainCard } = plainRes.body.data.card;
    expect(carriedCard).toEqual(plainCard);
  });

  it('names the pattern of the coat it was born with, not of a coat bought since', async () => {
    const foal = await chestnutFoal('Bought', { SB1_Sabino1: 'SB1/n' }, { hasSabino: true });
    await prisma.horseBirthShade.create({
      data: { horseId: foal.id, colorName: 'Chestnut', shade: 'dark' },
    });
    // White Grey is too pale for a pattern to show: the born coat decides, not this one.
    await prisma.horse.update({
      where: { id: foal.id },
      data: { phenotype: { ...foal.phenotype, colorName: 'White Grey', shade: 'standard' } },
    });
    const res = await readCard(foal.id, ownerAuth);
    expect(res.body.data.card).toMatchObject({
      colorName: 'Chestnut',
      shade: 'dark',
      whitePattern: 'Sabino',
    });
  });

  it('refuses a polluted read (duplicate id query) and shows nothing for it', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal9`);
    const polluted = await authed(request(app).get(`/api/v1/horses/${foal.id}/birth-card?id=1&id=2`), ownerAuth);
    expect(polluted.status).toBe(400);
    expect(polluted.body.data).toBeUndefined();
    expect(await markerCount(foal.id)).toBe(0);
  });

  it('shows the card again after a reload, until it is dismissed', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal7`);
    expect((await readCard(foal.id, ownerAuth)).body.data.card).not.toBeNull();
    expect((await readCard(foal.id, ownerAuth)).body.data.card).not.toBeNull();
    expect(await markerCount(foal.id)).toBe(0);

    await dismissCard(foal.id, ownerAuth);
    expect((await readCard(foal.id, ownerAuth)).body.data).toEqual({ card: null });
  });

  it('records a repeated dismiss once and writes nothing for a grown horse', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal8`);
    expect((await dismissCard(foal.id, ownerAuth)).status).toBe(200);
    expect((await dismissCard(foal.id, ownerAuth)).status).toBe(200);
    expect(await markerCount(foal.id)).toBe(1);

    const grown = await dismissCard(dam.id, ownerAuth);
    expect(grown.status).toBe(200);
    // Truthful reply: nothing was recorded for a grown horse.
    expect(grown.body.data).toEqual({ dismissed: false });
    expect(await markerCount(dam.id)).toBe(0);
  });

  it('never names a hidden trait, and carries no genotype or odds', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal2`, {
      sireId: sire.id,
      damId: dam.id,
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: ['confident'] },
    });

    const res = await readCard(foal.id, ownerAuth);
    expect(res.body.data.card.traits).toEqual([{ name: 'Brave' }]);
    const text = JSON.stringify(res.body).toLowerCase();
    expect(text).not.toContain('confident');
    expect(text).not.toContain('genotype');
    expect(text).not.toContain('hidden');
    expect(text).not.toContain('probab');
  });

  it('shows a foal with no recorded parents or traits as nulls and an empty list', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal3`);
    const res = await readCard(foal.id, ownerAuth);
    expect(res.body.data.card.sire).toBeNull();
    expect(res.body.data.card.dam).toBeNull();
    expect(res.body.data.card.traits).toEqual([]);
  });

  it('records simultaneous dismissals as exactly one marker', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal4`);
    const results = await Promise.all([
      dismissCard(foal.id, ownerAuth),
      dismissCard(foal.id, ownerAuth),
      dismissCard(foal.id, ownerAuth),
    ]);
    results.forEach(r => expect(r.status).toBe(200));
    expect(await markerCount(foal.id)).toBe(1);
  });

  it('is not shown for a grown horse and leaves no marker', async () => {
    const res = await readCard(dam.id, ownerAuth);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ card: null });
    expect(await markerCount(dam.id)).toBe(0);
  });

  it("answers 404 for someone else's foal and leaves no marker", async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal5`);
    const res = await readCard(foal.id, otherAuth);
    expect(res.status).toBe(404);
    const dismissed = await dismissCard(foal.id, otherAuth);
    expect(dismissed.status).toBe(404);
    expect(await markerCount(foal.id)).toBe(0);
    expect(other.id).not.toBe(owner.id);
  });

  it('shows the card to a new owner of the same foal once more (once per foal per owner)', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Foal6`);
    expect((await readCard(foal.id, ownerAuth)).body.data.card).not.toBeNull();
    await dismissCard(foal.id, ownerAuth);
    await prisma.horse.update({ where: { id: foal.id }, data: { userId: other.id } });
    expect((await readCard(foal.id, otherAuth)).body.data.card).not.toBeNull();
    await dismissCard(foal.id, otherAuth);
    expect((await readCard(foal.id, otherAuth)).body.data.card).toBeNull();
    expect(await markerCount(foal.id)).toBe(2);
  });
});

/**
 * Equoria-8om7v: the card read phenotype.markings, which nothing writes. These
 * foals are born through the real foaling service, so the card is read against
 * the shape a real foal is stored in.
 */
describe('birth card markings of a really born foal', () => {
  const noLegs = { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' };

  /**
   * Foal a mare bred to a stallion, both carrying the given markings. The
   * constant rng makes every inherited slot come from the sire.
   */
  async function bornFoal(label, parentMarkings) {
    const adult = { dateOfBirth: gameCalendarDate(new Date(), -5 * 7), age: 5, healthStatus: 'Good' };
    const marked = () => {
      const colour = fixtureColor();
      return { ...colour, phenotype: { ...colour.phenotype, ...parentMarkings } };
    };
    const stallion = await makeHorse(owner.id, `${fixturePrefix}-${label}-Sire`, {
      ...adult,
      ...marked(),
      sex: 'Stallion',
    });
    const mare = await makeHorse(owner.id, `${fixturePrefix}-${label}-Dam`, {
      ...adult,
      ...marked(),
      inFoalSinceDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      pregnancySireId: stallion.id,
      pendingFoalName: `${fixturePrefix}-${label}-Foal`,
    });
    const { foal } = await createFoalFromPregnancy({ damId: mare.id, options: { rng: () => 0.1 } });
    createdHorseIds.push(foal.id);
    return prisma.horse.findUnique({ where: { id: foal.id } });
  }

  const storedMarkings = ({ faceMarking, legMarkings, advancedMarkings, modifiers }) => ({
    faceMarking,
    legMarkings,
    advancedMarkings,
    modifiers,
  });

  it('shows the face, leg and other markings the foal was born with', async () => {
    const foal = await bornFoal('marked', {
      faceMarking: 'blaze',
      legMarkings: { ...noLegs, frontLeft: 'sock', hindRight: 'stocking' },
      advancedMarkings: { bloodyShoulderPresent: true, snowflakePresent: false, frostPresent: false },
      modifiers: { isSooty: true, isFlaxen: false, hasPangare: false, isRabicano: false },
    });
    // The foal really was born marked.
    expect(foal.phenotype.faceMarking).not.toBe('none');
    expect(foal.phenotype.legMarkings.frontLeft).not.toBe('none');
    expect(foal.phenotype.advancedMarkings.bloodyShoulderPresent).toBe(true);
    expect(foal.phenotype.modifiers.isSooty).toBe(true);

    const res = await readCard(foal.id, ownerAuth);
    expect(res.status).toBe(200);
    expect(res.body.data.card.markings).toEqual(storedMarkings(foal.phenotype));
  }, 60000);

  it('shows no marking on a foal born without any', async () => {
    const foal = await bornFoal('plain', {
      faceMarking: 'none',
      legMarkings: noLegs,
      advancedMarkings: { bloodyShoulderPresent: false, snowflakePresent: false, frostPresent: false },
      modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
    });

    const res = await readCard(foal.id, ownerAuth);
    expect(res.status).toBe(200);
    const { markings } = res.body.data.card;
    expect(markings.faceMarking).toBe('none');
    expect(markings.legMarkings).toEqual(noLegs);
    expect(Object.values(markings.advancedMarkings)).not.toContain(true);
    expect(Object.values(markings.modifiers)).not.toContain(true);
  }, 60000);

  it('carries null markings for a foal with none recorded', async () => {
    const foal = await makeHorse(owner.id, `${fixturePrefix}-Unrecorded`, {
      phenotype: { colorName: 'Bay', shade: 'standard' },
    });
    const res = await readCard(foal.id, ownerAuth);
    expect(res.body.data.card.markings).toBeNull();
  });
});

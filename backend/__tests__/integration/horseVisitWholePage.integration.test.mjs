/**
 * A visitor sees everything on a horse's page, read-only (owner rulings
 * 2026-10-28: q205 Care Team and "they can see everything on a horse's page";
 * q215 the show record; q174 / q213 Trait Discovery with a hidden COUNT and
 * dormant traits by name; q214 the coat shade).
 *
 * GET /horses/:id/visit, through the real app and the real test database, as
 * another player. Hidden trait names and the genotype still never leave.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestShow } from '../../tests/helpers/testAuth.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import {
  approvedTraitDescriptions,
  negativeTraitIds,
  positiveTraitIds,
} from '../helpers/approvedTraitDescriptions.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../utils/gameTime.mjs';

const hiddenKeys = ['heart', 'competitive'];

describe('GET /horses/:id/visit shows the whole horse page (q205)', () => {
  const tag = randomBytes(4).toString('hex');
  let owner;
  let visitor;
  let breed;
  let horse;
  const shows = [];
  const staff = {};

  beforeAll(async () => {
    owner = await createTestUser({ role: 'user' });
    visitor = await createTestUser({ role: 'user' });
    breed = await prisma.breed.create({ data: { name: `TestFixture-VisitWholeBreed ${tag}` } });
    horse = await prisma.horse.create({
      data: {
        ...fixtureColor(),
        phenotype: {
          colorName: 'Bay',
          shade: 'dark',
          faceMarking: 'blaze',
          legMarkings: { frontLeft: 'sock' },
        },
        name: `VisitWholeHorse ${tag}`,
        sex: 'Mare',
        temperament: 'Willing',
        dateOfBirth: gameCalendarDate(new Date(), -40),
        horseXp: 2350,
        speed: 61,
        focus: 47,
        bondScore: 33,
        conformationScores: { head: 70, neck: 72, legs: 55, overallConformation: 66 },
        gaitScores: { walk: 60, trot: 62, canter: 64, gallop: 66, gaiting: null },
        disciplineScores: { Dressage: 12 },
        breed: { connect: { id: breed.id } },
        user: { connect: { id: owner.user.id } },
        epigeneticModifiers: {
          positive: ['resilient'],
          negative: [],
          hidden: hiddenKeys,
          dormant: ['fearful'],
        },
      },
    });
    // One result per show and horse (unique), so one show per placing.
    const placings = [1, 1, 2, 3, 5];
    for (const [i] of placings.entries()) {
      shows.push(await createTestShow({ name: `VisitWholeShow ${tag} ${i}`, discipline: 'Dressage' }));
    }
    const result = (placement, show) => ({
      horseId: horse.id,
      showId: show.id,
      score: 80,
      placement,
      discipline: 'Dressage',
      runDate: new Date('2026-06-01T10:00:00Z'),
      showName: show.name,
      prizeWon: placement === 1 ? 500 : 100,
    });
    await prisma.competitionResult.createMany({
      data: placings.map((placement, i) => result(placement, shows[i])),
    });
    staff.trainer = await prisma.trainer.create({
      data: {
        firstName: 'Alice',
        lastName: `Thornton${tag}`,
        personality: 'focused',
        starLevel: 'advanced',
        speciality: 'Dressage',
        userId: owner.user.id,
      },
      select: { id: true },
    });
    await prisma.trainerAssignment.create({
      data: { trainerId: staff.trainer.id, horseId: horse.id, userId: owner.user.id },
    });
    staff.groom = await prisma.groom.create({
      data: {
        name: `Maya ${tag}`,
        personality: 'gentle',
        starLevel: 'novice',
        userId: owner.user.id,
      },
      select: { id: true },
    });
    await prisma.groomAssignment.create({
      data: { foalId: horse.id, groomId: staff.groom.id, userId: owner.user.id },
    });
  });

  afterAll(async () => {
    const cleanup = createCleanupTracker();
    cleanup.add(
      () => (horse ? prisma.competitionResult.deleteMany({ where: { horseId: horse.id } }) : null),
      'results',
    );
    cleanup.add(
      () => (horse ? prisma.trainerAssignment.deleteMany({ where: { horseId: horse.id } }) : null),
      'trainer assignment',
    );
    cleanup.add(
      () => (horse ? prisma.groomAssignment.deleteMany({ where: { foalId: horse.id } }) : null),
      'groom assignment',
    );
    cleanup.add(
      () => (staff.trainer ? prisma.trainer.deleteMany({ where: { id: staff.trainer.id } }) : null),
      'trainer',
    );
    cleanup.add(() => (staff.groom ? prisma.groom.deleteMany({ where: { id: staff.groom.id } }) : null), 'groom');
    cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: shows.map(s => s.id) } } }), 'shows');
    cleanup.add(() => (horse ? prisma.horse.deleteMany({ where: { id: horse.id } }) : null), 'horse');
    cleanup.add(() => (breed ? prisma.breed.deleteMany({ where: { id: breed.id } }) : null), 'breed');
    cleanup.add(
      () => prisma.user.deleteMany({ where: { id: { in: [owner?.user.id, visitor?.user.id].filter(Boolean) } } }),
      'users',
    );
    await cleanup.run();
  });

  it('carries the show record, horse details, care team and trait discovery, and no hidden name', async () => {
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/visit`)
      .set('Authorization', `Bearer ${visitor.token}`);

    expect(res.status).toBe(200);
    const view = res.body.data;
    expect(view.isOwn).toBe(false);
    expect(view.showRecord).toEqual({
      wins: 2,
      secondPlaces: 1,
      thirdPlaces: 1,
      winnings: 1300,
      points: 2350,
    });
    expect(view).toMatchObject({
      colorName: 'Bay',
      shade: 'dark',
      faceMarking: 'blaze',
      legMarkings: { frontLeft: 'sock' },
      temperament: 'Willing',
    });
    expect(typeof view.dateOfBirth).toBe('string');
    expect(view.careTeam).toEqual({
      trainer: { name: `Alice Thornton${tag}`, starLevel: 'advanced' },
      groom: { name: `Maya ${tag}`, starLevel: 'novice' },
      rider: null,
    });
    expect(view.traitDiscovery.positive.map(t => t.label)).toEqual(['Resilient']);
    expect(view.traitDiscovery.dormant.map(t => t.label)).toEqual(['Fearful']);
    expect(view.traitDiscovery.hiddenCount).toBe(2);

    const body = JSON.stringify(res.body);
    for (const key of hiddenKeys) {
      expect(body).not.toContain(key);
    }
    expect(body).not.toContain('rarity');
    expect(view).not.toHaveProperty('colorGenotype');
    expect(view).not.toHaveProperty('userId');
  });

  it('shows a visitor the approved words for every revealed trait (Q-DESK-1116)', async () => {
    const allTraitHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `VisitAllTraits ${tag}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -40),
        age: 5,
        userId: owner.user.id,
        epigeneticModifiers: { positive: positiveTraitIds, negative: negativeTraitIds, hidden: [] },
      }),
    });

    try {
      const res = await request(app)
        .get(`/api/v1/horses/${allTraitHorse.id}/visit`)
        .set('Authorization', `Bearer ${visitor.token}`);

      expect(res.status).toBe(200);
      const { positive, negative } = res.body.data.traitDiscovery;
      expect(Object.fromEntries([...positive, ...negative].map(t => [t.key, t.description]))).toEqual(
        approvedTraitDescriptions,
      );
    } finally {
      await prisma.horse.deleteMany({ where: { id: allTraitHorse.id } });
    }
  });

  // Equoria-bj9pb (q205): a visitor reads the same marking words as the owner.
  const advancedWords = [
    'bloodyShoulderPresent',
    'snowflakePresent',
    'frostPresent',
    'bodyWhitePresent',
    'sparseManeTailPresent',
  ];
  const modifierWords = ['isSooty', 'isFlaxen', 'hasPangare', 'isRabicano'];
  const allTrue = names => Object.fromEntries(names.map(name => [name, true]));

  /** A mare of the owner's with this coat, read by the visitor and then removed. */
  const withCoat = async (markingGroups, read) => {
    const coat = fixtureColor();
    delete coat.phenotype.advancedMarkings;
    delete coat.phenotype.modifiers;
    const marked = await prisma.horse.create({
      data: await testHorseData(prisma, {
        colorGenotype: coat.colorGenotype,
        phenotype: { ...coat.phenotype, ...markingGroups },
        name: `VisitMarked ${tag} ${randomBytes(4).toString('hex')}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -40),
        age: 5,
        userId: owner.user.id,
      }),
    });
    try {
      const res = await request(app)
        .get(`/api/v1/horses/${marked.id}/visit`)
        .set('Authorization', `Bearer ${visitor.token}`);
      expect(res.status).toBe(200);
      await read(res, marked);
    } finally {
      await prisma.horse.deleteMany({ where: { id: marked.id } });
    }
  };

  it('shows a visitor every marking word the owner reads (Equoria-bj9pb)', async () => {
    const stored = {
      advancedMarkings: allTrue(advancedWords),
      modifiers: allTrue(modifierWords),
    };

    await withCoat(stored, async (res, marked) => {
      expect(res.body.data.advancedMarkings).toEqual(stored.advancedMarkings);
      expect(res.body.data.modifiers).toEqual(stored.modifiers);

      const own = await request(app).get(`/api/v1/horses/${marked.id}`).set('Authorization', `Bearer ${owner.token}`);
      expect(own.status).toBe(200);
      expect(own.body.data.phenotype.advancedMarkings).toEqual(res.body.data.advancedMarkings);
      expect(own.body.data.phenotype.modifiers).toEqual(res.body.data.modifiers);
    });
  });

  it('sends no marking group when no word is set or none is stored (Equoria-bj9pb)', async () => {
    const noneSet = {
      advancedMarkings: Object.fromEntries(advancedWords.map(name => [name, false])),
      modifiers: Object.fromEntries(modifierWords.map(name => [name, false])),
    };

    for (const stored of [noneSet, {}]) {
      await withCoat(stored, res => {
        expect(res.body.data).toMatchObject({ advancedMarkings: null, modifiers: null });
      });
    }
  });

  it('sends a visitor only the named words that are true (Equoria-bj9pb)', async () => {
    const stored = {
      advancedMarkings: {
        frostPresent: true,
        snowflakePresent: false,
        bodyWhitePresent: 'yes',
        inventedAdvancedKey: true,
      },
      modifiers: { isSooty: true, isFlaxen: 'yes', hasPangare: false, inventedModifierKey: true },
    };

    await withCoat(stored, res => {
      expect(res.body.data.advancedMarkings).toEqual({ frostPresent: true });
      expect(res.body.data.modifiers).toEqual({ isSooty: true });
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('inventedAdvancedKey');
      expect(body).not.toContain('inventedModifierKey');
      expect(body).not.toContain('colorGenotype');
    });
  });

  // Coordinator directive 2026-10-28 (q205): the visitor page is the owner's
  // page read-only, so the visit carries every section's data.
  it('carries every visitor tab: all stats, disciplines, conformation, gaits, health, offspring', async () => {
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/visit`)
      .set('Authorization', `Bearer ${visitor.token}`);

    expect(res.status).toBe(200);
    const view = res.body.data;
    // Old contract: all twelve stats. Ruling CHAT-1208-TEN-STAT (Equoria-10u77.2): the ten
    // stats; the retired boldness and endurance are not shown.
    expect(Object.keys(view.stats)).toHaveLength(10);
    expect(view.stats).not.toHaveProperty('boldness');
    expect(view.stats).not.toHaveProperty('endurance');
    expect(view.stats).toMatchObject({ speed: 61, focus: 47 });
    expect(view.conformation).toEqual({ head: 70, neck: 72, legs: 55, overallConformation: 66 });
    expect(view.gaitScores).toEqual({ walk: 60, trot: 62, canter: 64, gallop: 66, gaiting: null });
    expect(view.disciplineScores).toEqual({ Dressage: 12 });
    expect(view.bondScore).toBe(33);
    expect(typeof view.displayedHealth).toBe('string');
    expect(typeof view.feedHealth).toBe('string');
    expect(view.breedId).toBe(breed.id);
    expect(view.offspring).toEqual([]);
  });

  it('pages the show ledger for a visitor at /visit/show-results, and 404s a missing horse', async () => {
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/visit/show-results?page=1&limit=50`)
      .set('Authorization', `Bearer ${visitor.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(5);
    expect(res.body.data.map(row => row.placement).sort()).toEqual([1, 1, 2, 3, 5]);
    expect(res.body.pagination).toMatchObject({ totalRecords: 5, totalPages: 1 });

    const missing = await request(app)
      .get('/api/v1/horses/2147483000/visit/show-results')
      .set('Authorization', `Bearer ${visitor.token}`);
    expect(missing.status).toBe(404);
  });
});

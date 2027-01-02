/**
 * backfill-appearance-hair and a foal whose hair block was stored waiting for
 * its horse number (Equoria-okhvz): the script finishes it like a foal that
 * waited for its parents. Real test database, no mocks; the run is scoped to
 * the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearanceHair } from './backfill-appearance-hair.mjs';
import {
  buildFoundationHairBlock,
  buildLateInheritedHairBlock,
  quarantinedHairBlock,
  seededHairRandom,
} from '../modules/horses/services/appearanceHairModel.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `hairLateSeedTests${Date.now()}`;
const seed = `${stamp}seed`;
const created = [];
const ids = {};

const record = (hair, extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 210, sooty: 640, pangare: 120, flaxen: 870 },
  provenance: { kind: 'legacySeed' },
  problems: [],
  hair,
  ...extra,
});
const parentHair = label => buildFoundationHairBlock({ rng: seededHairRandom(label, 'okhvz') });

async function horseWith(label, tendencies, sireId = null, damId = null) {
  const breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}${label}`,
      sex: 'Mare',
      age: 4,
      breedId: breed.id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  created.push(horse.id);
  ids[label] = horse.id;
  await prisma.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(tendencies)}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
    WHERE id = ${horse.id}
  `;
}

beforeAll(async () => {
  await horseWith('sire', record(parentHair('sire')));
  await horseWith('dam', record(parentHair('dam')));
  const waiting = record(quarantinedHairBlock('inherited', [{ code: 'lateSeedMissing' }]), {
    provenance: { kind: 'inherited' },
    problems: [{ code: 'hairBlockQuarantined', reasons: ['lateSeedMissing'] }],
  });
  await horseWith('foal', waiting, ids.sire, ids.dam);
}, 60000);

afterAll(async () => {
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: created } } });
  expect(count).toBe(created.length);
}, 60000);

describe('Equoria-okhvz | a stored foal that waits for its horse number', () => {
  it('is finished by the backfill, and its problem entry goes', async () => {
    const summary = await backfillAppearanceHair({ seed, apply: true, horseIds: created, log: () => {} });
    expect(summary).toMatchObject({ lateInherited: 1, stillAwaitingParents: 0, written: 1, failed: 0 });

    const { appearanceTendencies } = await prisma.horse.findUnique({
      where: { id: ids.foal },
      select: { appearanceTendencies: true },
    });
    expect(appearanceTendencies.hair.status).toBe('current');
    expect(appearanceTendencies.hair).toEqual(
      buildLateInheritedHairBlock({
        horseId: `${seed}:${ids.foal}`,
        sireHair: parentHair('sire'),
        damHair: parentHair('dam'),
      }),
    );
    expect(appearanceTendencies.problems).toEqual([]);
  });
});

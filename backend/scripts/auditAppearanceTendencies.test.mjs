/**
 * audit-appearance-tendencies (Equoria-8xxnf.24): the read-only report counts a
 * record whose stored pigment block the reader ignores (invalid, or a model
 * version this code does not know) as ignoredPigment and lists its horse id,
 * the same horses the pigment backfill dry run lists as unreadablePigmentKept,
 * instead of counting it current. Real database; the audit is scoped to the
 * horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { auditAppearanceTendencies } from './audit-appearance-tendencies.mjs';
import { backfillAppearancePigment } from './backfill-appearance-pigment.mjs';
import { buildFoundationPigmentBlock } from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededPigmentRandom } from '../modules/horses/services/appearancePigmentModel.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `auditTendencies${Date.now()}`;
const ids = {};
let breed;

const fourValues = { bayBlackDistribution: 210, sooty: 640, pangare: 120, flaxen: 870 };
const v1 = (extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: fourValues,
  provenance: { kind: 'legacySeed' },
  problems: [],
  ...extra,
});
const goodPigment = () => buildFoundationPigmentBlock({ rng: seededPigmentRandom('audit', 'test') });

async function horseWith(label, tendencies) {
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
  const json = tendencies === null ? null : JSON.stringify(tendencies);
  await prisma.$executeRaw`UPDATE horses SET "appearanceTendencies" = ${json}::jsonb WHERE id = ${horse.id}`;
  ids[label] = horse.id;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan" is missing; run npm run seed:breeds.');
  }
  await horseWith('currentNoPigment', v1());
  await horseWith('currentWithPigment', v1({ pigment: goodPigment() }));
  await horseWith('unknownVersion', v1({ pigment: { ...goodPigment(), pigmentModelVersion: 99 } }));
  await horseWith('invalidBlock', v1({ pigment: { pigmentModelVersion: 1, status: 'current', nonsense: true } }));
  await horseWith('missing', null);
  await horseWith('unreadable', { recordVersion: 99 });
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('audit-appearance-tendencies: ignored pigment blocks', () => {
  it('reports an invalid or unknown-version pigment block instead of counting it current', async () => {
    const report = await auditAppearanceTendencies({ horseIds: Object.values(ids), log: () => {} });

    expect(report.scanned).toBe(6);
    expect(report.states).toEqual({
      current: 2,
      ignoredPigment: 2,
      missing: 1,
      quarantined: 0,
      unreadable: 1,
    });
    expect(report.ids.ignoredPigment).toEqual([ids.unknownVersion, ids.invalidBlock].sort((a, b) => a - b));
    expect(report.ids.missing).toEqual([ids.missing]);
    expect(report.ids.unreadable).toEqual([ids.unreadable]);
    // The four values of an ignored-pigment record are still readable and still audited.
    expect(report.provenance.legacySeed).toBe(4);
  });

  it('lists the same horses as the pigment backfill dry run', async () => {
    const audit = await auditAppearanceTendencies({ horseIds: Object.values(ids), log: () => {} });
    const dryRun = await backfillAppearancePigment({
      seed: `${stamp}seed`,
      horseIds: Object.values(ids),
      log: () => {},
      apply: false,
    });

    expect(dryRun.unreadablePigmentIds).toEqual(audit.ids.ignoredPigment);
    expect(dryRun.unreadablePigmentKept).toBe(audit.states.ignoredPigment);
  });
});

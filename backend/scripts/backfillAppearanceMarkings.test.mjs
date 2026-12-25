/**
 * backfill-appearance-markings (Equoria-8xxnf.13): adds the dark
 * ordinary-white and development blocks to hidden tendency records written
 * before they existed.
 *
 * Existing horses are seeded from the marking words they show (every region
 * 'legacyInferred'), and their saved masks read back as exactly those words,
 * so the cutover changes nothing anyone sees. The four tendencies and the
 * pigment block are copied exactly; the phenotype is never rewritten; a foal
 * waiting for its parents' blocks is finished once they have them; a horse
 * with no marking words is quarantined, never guessed; saved masks are never
 * redrawn. Dry run first, deterministic, idempotent, writes only that column.
 * Real database; every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearanceMarkings } from './backfill-appearance-markings.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildLateInheritedOrdinaryWhite,
  buildLegacySeedOrdinaryWhite,
  ordinaryWhiteLabelsOf,
  quarantinedOrdinaryWhiteBlock,
} from '../modules/horses/services/appearanceMarkingRecord.mjs';
import { legRegions } from '../modules/horses/services/appearanceMarkingGeometry.mjs';
import { buildFoundationPigmentBlock } from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededPigmentRandom } from '../modules/horses/services/appearancePigmentModel.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `markingsBackfill${Date.now()}`;
const seed = `${stamp}seed`;
/** What a draw is made from: the secret seed and the horse's number (Equoria-8xxnf.40). */
const drawId = id => `${seed}:${id}`;
const ids = {};
let breed;

const fourValues = { bayBlackDistribution: 210, sooty: 640, pangare: 120, flaxen: 870 };
const pigment = buildFoundationPigmentBlock({ rng: seededPigmentRandom('kept', 'markingsTest') });
const v1 = (extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: fourValues,
  provenance: { kind: 'legacySeed' },
  problems: [],
  pigment,
  ...extra,
});
const showing = (face, legs) => ({
  colorName: 'Bay',
  faceMarking: face,
  legMarkings: Object.fromEntries(legRegions.map((leg, i) => [leg, legs[i]])),
});
const savedWords = development => {
  const labels = ordinaryWhiteLabelsOf(development);
  return [labels.face.legacyTerm, ...legRegions.map(leg => labels.legs[leg].legacyTerm)];
};
const waitingBlock = quarantinedOrdinaryWhiteBlock('inherited', [
  { code: 'parentOrdinaryWhiteNotCurrent', parent: 'sire', state: 'missing' },
  { code: 'parentOrdinaryWhiteNotCurrent', parent: 'dam', state: 'missing' },
]);

async function horseWith(label, { phenotype, tendencies = null, sireId = null, damId = null }, into = ids) {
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
  const json = value => (value === null ? null : JSON.stringify(value));
  await prisma.$executeRaw`
    UPDATE horses
    SET phenotype = ${json(phenotype)}::jsonb,
        "colorGenotype" = ${JSON.stringify({ E_Extension: 'E/e', A_Agouti: 'A/a', TO_Tobiano: 'TO/to' })}::jsonb,
        "appearanceTendencies" = ${json(tendencies)}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
    WHERE id = ${horse.id}
  `;
  into[label] = horse.id;
}

const rows = async (scope = ids) =>
  Object.fromEntries(
    (await prisma.horse.findMany({ where: { id: { in: Object.values(scope) } } })).map(row => [
      Object.keys(scope).find(label => scope[label] === row.id),
      row,
    ]),
  );

const run = (options = {}) =>
  backfillAppearanceMarkings({ seed, horseIds: Object.values(ids), log: () => {}, batchSize: 3, ...options });

const withBlocks = buildFoundationOrdinaryWhite({
  markingBias: null,
  liveMarkings: showing('star', ['none', 'none', 'coronet', 'none']),
  rng: seededRng(0xb1),
});

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed?.breedGeneticProfile?.markingBias) {
    throw new Error('Seeded breed "Morgan" with marking data is missing; run npm run seed:breeds.');
  }
  await horseWith('blazeStockings', {
    phenotype: showing('blaze', ['stocking', 'sock', 'stocking', 'pastern']),
    tendencies: v1(),
  });
  await horseWith('plain', { phenotype: showing('none', ['none', 'none', 'none', 'none']), tendencies: v1() });
  await horseWith('noWords', { phenotype: { colorName: 'Bay' }, tendencies: v1() });
  await horseWith('hasBlocks', {
    phenotype: showing('star', ['none', 'none', 'coronet', 'none']),
    tendencies: v1(withBlocks),
  });
  await horseWith('quarantined', {
    phenotype: showing('star', ['none', 'none', 'none', 'none']),
    tendencies: {
      ...v1(),
      status: 'quarantined',
      values: null,
      pigment: undefined,
      problems: [{ code: 'noBreedMeans' }],
    },
  });
  await horseWith('noRecord', { phenotype: showing('snip', ['none', 'none', 'none', 'none']) });
  await horseWith('unreadable', {
    phenotype: showing('none', ['none', 'none', 'none', 'none']),
    tendencies: { recordVersion: 99 },
  });
  await horseWith('foal', {
    phenotype: showing('strip', ['sock', 'none', 'coronet', 'coronet']),
    tendencies: v1({ provenance: { kind: 'inherited' }, ordinaryWhite: waitingBlock }),
    sireId: ids.blazeStockings,
    damId: ids.plain,
  });
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('backfill-appearance-markings', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const before = await rows();
    const summary = await run();
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 8,
      seeded: 2,
      quarantined: 1,
      quarantinedIds: [ids.noWords],
      alreadyHasBlocks: 1,
      notCurrent: 2,
      unreadableKept: 1,
      unreadableIds: [ids.unreadable],
      // In a dry run the parents are not written, so the foal still waits.
      awaitingParents: 1,
      stillAwaitingParents: 1,
      written: 0,
    });
    expect(await rows()).toEqual(before);
  });

  it('--apply adds the blocks, copying the tendencies and pigment exactly and touching nothing else', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ mode: 'apply', written: 4, lateInherited: 1, changedDuringRun: 0, failed: 0 });

    const after = await rows();
    for (const label of Object.keys(ids)) {
      const { appearanceTendencies: _a, updatedAt: _u, ...rest } = after[label];
      const { appearanceTendencies: _b, updatedAt: _v, ...restBefore } = before[label];
      expect(rest).toEqual(restBefore);
    }
    for (const label of ['blazeStockings', 'plain', 'noWords', 'foal']) {
      const { ordinaryWhite: _o, development: _d, ...rest } = after[label].appearanceTendencies;
      const { ordinaryWhite: _p, development: _e, ...restBefore } = before[label].appearanceTendencies;
      expect(rest).toEqual(restBefore);
      expect(readAppearanceTendencyRecord(after[label].appearanceTendencies).state).toBe('current');
    }
    for (const label of ['hasBlocks', 'quarantined', 'noRecord', 'unreadable']) {
      expect(after[label].appearanceTendencies).toEqual(before[label].appearanceTendencies);
    }
  });

  it('existing horses keep every marking they show, as legacyInferred masks; no words, no guess', async () => {
    const after = await rows();
    const stored = label => readAppearanceTendencyRecord(after[label].appearanceTendencies);
    for (const [label, words] of [
      ['blazeStockings', ['blaze', 'stocking', 'sock', 'stocking', 'pastern']],
      ['plain', ['none', 'none', 'none', 'none', 'none']],
    ]) {
      const read = stored(label);
      expect(read.ignoredOrdinaryWhite).toBeUndefined();
      expect(Object.values(read.record.ordinaryWhite.provenance.regions)).toEqual(Array(5).fill('legacyInferred'));
      expect(savedWords(read.record.development)).toEqual(words);
      expect(after[label].appearanceTendencies).toMatchObject(
        buildLegacySeedOrdinaryWhite({
          horseId: drawId(ids[label]),
          markingBias: breed.breedGeneticProfile.markingBias,
          colorGenotype: after[label].colorGenotype,
          phenotype: after[label].phenotype,
        }),
      );
    }
    expect(stored('noWords').record.ordinaryWhite.problems).toEqual([{ code: 'liveMarkingsMissing' }]);
    expect(Object.hasOwn(after.noWords.appearanceTendencies, 'development')).toBe(false);
    // The phenotype itself is never rewritten.
    expect(after.noWords.phenotype).toEqual({ colorName: 'Bay' });
  });

  it('a waiting foal inherits from its parents’ new blocks with the late, seeded rule', async () => {
    const after = await rows();
    const expected = buildLateInheritedOrdinaryWhite({
      horseId: drawId(ids.foal),
      sireBlock: after.blazeStockings.appearanceTendencies.ordinaryWhite,
      damBlock: after.plain.appearanceTendencies.ordinaryWhite,
      colorGenotype: after.foal.colorGenotype,
      liveMarkings: after.foal.phenotype,
      relatedness: { sireInbreeding: 0, damInbreeding: 0 },
    });
    expect(after.foal.appearanceTendencies).toMatchObject(expected);
    expect(savedWords(after.foal.appearanceTendencies.development)).toEqual([
      'strip',
      'sock',
      'none',
      'coronet',
      'coronet',
    ]);
  });

  it('is idempotent and never redraws a saved mask: a second run writes nothing', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ written: 0, seeded: 0, lateInherited: 0, alreadyHasBlocks: 5 });
    expect(await rows()).toEqual(before);
  });
});

describe('stored blocks this code cannot read', () => {
  const kept = {};

  beforeAll(async () => {
    const future = { ...withBlocks.ordinaryWhite, ordinaryWhiteModelVersion: 99 };
    await horseWith(
      'futureBlocks',
      {
        phenotype: showing('star', ['none', 'none', 'coronet', 'none']),
        tendencies: v1({ ordinaryWhite: future, development: withBlocks.development }),
      },
      kept,
    );
  }, 60000);

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: Object.values(kept) } } });
    expect(count).toBe(Object.values(kept).length);
  });

  it('are reported and never replaced; the tendencies and pigment stay readable', async () => {
    const before = await prisma.horse.findUnique({ where: { id: kept.futureBlocks } });
    const read = readAppearanceTendencyRecord(before.appearanceTendencies);
    expect(read.state).toBe('current');
    expect(read.record.values).toEqual(fourValues);
    expect(read.ignoredOrdinaryWhite.map(problem => problem.code)).toContain('wrongOrdinaryWhiteModelVersion');
    for (const apply of [false, true]) {
      const summary = await backfillAppearanceMarkings({ seed, horseIds: [kept.futureBlocks], log: () => {}, apply });
      expect(summary).toMatchObject({
        scanned: 1,
        unreadableBlocksKept: 1,
        unreadableBlockIds: [kept.futureBlocks],
        seeded: 0,
        written: 0,
      });
    }
    const after = await prisma.horse.findUnique({ where: { id: kept.futureBlocks } });
    expect(after.appearanceTendencies).toEqual(before.appearanceTendencies);
  });
});

/**
 * Review round 1, I-1 (general case): a parent whose block is quarantined for
 * a reason that never clears must not keep its line waiting forever. The
 * waiting foal is finished with that parent stood in for.
 */
describe('a foal waiting on a parent whose block can never become current', () => {
  const line = {};

  beforeAll(async () => {
    await horseWith(
      'stuckSire',
      {
        phenotype: { colorName: 'Bay' },
        tendencies: v1({
          ordinaryWhite: quarantinedOrdinaryWhiteBlock('legacySeed', [{ code: 'liveMarkingsMissing' }]),
        }),
      },
      line,
    );
    await horseWith(
      'currentDam',
      { phenotype: showing('star', ['none', 'none', 'coronet', 'none']), tendencies: v1(withBlocks) },
      line,
    );
    await horseWith(
      'waitingFoal',
      {
        phenotype: showing('snip', ['pastern', 'none', 'none', 'none']),
        tendencies: v1({ provenance: { kind: 'inherited' }, ordinaryWhite: waitingBlock }),
        sireId: line.stuckSire,
        damId: line.currentDam,
      },
      line,
    );
  }, 60000);

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: Object.values(line) } } });
    expect(count).toBe(Object.values(line).length);
  });

  it('is finished with the stuck parent stood in for, and the stuck parent is left as it is', async () => {
    const before = await rows(line);
    const summary = await backfillAppearanceMarkings({
      seed,
      horseIds: Object.values(line),
      log: () => {},
      apply: true,
    });
    expect(summary).toMatchObject({
      scanned: 3,
      alreadyHasBlocks: 2,
      awaitingParents: 1,
      lateInherited: 1,
      stillAwaitingParents: 0,
      written: 1,
    });
    const after = await rows(line);
    expect(after.stuckSire.appearanceTendencies).toEqual(before.stuckSire.appearanceTendencies);
    expect(after.currentDam.appearanceTendencies).toEqual(before.currentDam.appearanceTendencies);
    const foal = readAppearanceTendencyRecord(after.waitingFoal.appearanceTendencies);
    expect(foal.record.ordinaryWhite.status).toBe('current');
    expect(foal.record.ordinaryWhite.problems).toEqual([
      { code: 'parentOrdinaryWhiteStoodIn', parent: 'sire', reasons: ['liveMarkingsMissing'] },
    ]);
    expect(savedWords(foal.record.development)).toEqual(['snip', 'pastern', 'none', 'none', 'none']);
  });
});

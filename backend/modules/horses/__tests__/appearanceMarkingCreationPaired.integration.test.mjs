/**
 * Equoria-8xxnf.13, review round 1 M-3: createHorse makes the same live horse
 * with and without the dark ordinary-white draws.
 *
 * Each case creates two horses from the same data with Math.random replaced by
 * the same seeded sequence. In one, the hidden tendency record is drawn in
 * full (tendencies, pigment, ordinary white and the developmental seed and
 * masks); in the other its random source fails at the first draw, so nothing
 * dark is drawn at all (the record is quarantined). Every live column of the
 * two horses is the same - genotype, colour, shade, markings, portrait, stats,
 * traits - so the dark draws take nothing from any live roll, for a founder
 * whose colour and markings createHorse rolls itself and for a foal created
 * from two parents. The drawn horse's saved masks read as exactly the
 * markings it was created with.
 *
 * Foaling (createFoalFromPregnancy) is paired the same way in
 * appearanceMarkingFoaling.integration.test.mjs, and the starter horses in
 * backend/__tests__/integration/starterHorseOrdinaryWhitePaired.integration.test.mjs.
 *
 * Real database, real createHorse. Math.random is replaced only so the two
 * horses can be compared roll for roll. Fixtures are test-owned and removed by
 * id, fail-loud.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';
import { ordinaryWhiteLabelsOf } from '../services/appearanceMarkingRecord.mjs';
import { legRegions } from '../services/appearanceMarkingGeometry.mjs';

const tag = randomBytes(4).toString('hex');
const userIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();
let breed;
let owner;

const noDarkDraws = () => {
  throw new Error('noDarkDraws');
};

/** Create a horse with Math.random seeded as `mathSeed` and the given dark source. */
async function pairedHorse(label, data, mathSeed, tendencyRng) {
  const mathRandom = jest.spyOn(Math, 'random').mockImplementation(seededTendencyRandom(mathSeed, 'owPaired'));
  try {
    const horse = await createHorse(
      { ...data, name: `OWPaired ${label} ${tag}`, userId: owner.id, breedId: breed.id },
      prisma,
      { tendencyRng },
    );
    horseIds.push(horse.id);
    return prisma.horse.findUnique({ where: { id: horse.id } });
  } finally {
    mathRandom.mockRestore();
  }
}

/** Both arms of one case: the dark record drawn, and nothing dark drawn. */
async function bothArms(label, data) {
  const drawn = await pairedHorse(`${label} drawn`, data, label, seededTendencyRandom(label, 'owPairedDark'));
  const none = await pairedHorse(`${label} none`, data, label, noDarkDraws);
  return { drawn, none };
}

/** Every column except identity, timestamps, name and the hidden tendency record. */
function liveColumns(row) {
  const {
    id: _id,
    createdAt: _created,
    updatedAt: _updated,
    name: _name,
    appearanceTendencies: _tendencies,
    ...live
  } = row;
  return live;
}

function expectMasksReadAsLiveWords(row) {
  const read = readAppearanceTendencyRecord(row.appearanceTendencies);
  expect(read.state).toBe('current');
  expect(read.record.ordinaryWhite.status).toBe('current');
  const labels = ordinaryWhiteLabelsOf(read.record.development);
  expect(labels.face.legacyTerm).toBe(row.phenotype.faceMarking);
  for (const leg of legRegions) {
    expect(labels.legs[leg].legacyTerm).toBe(row.phenotype.legMarkings[leg]);
  }
  return read.record;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans || !breed.breedGeneticProfile.markingBias) {
    throw new Error('Seeded breed "Morgan USA" with tendency means and marking data is missing.');
  }
  owner = await prisma.user.create({
    data: {
      email: `owpaired-${tag}@test.invalid`,
      username: `owpaired${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Paired',
      lastName: 'White',
      emailVerified: true,
    },
  });
  userIds.push(owner.id);
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('createHorse with and without the dark ordinary-white draws', () => {
  const adult = { age: 4, dateOfBirth: birthDateForAge(4) };

  it.each([
    ['founderMare', 'Mare'],
    ['founderStallion', 'Stallion'],
  ])(
    'a founder whose colour and markings createHorse rolls (%s): every live column is the same',
    async (label, sex) => {
      const { drawn, none } = await bothArms(label, { ...adult, sex });
      expect(liveColumns(drawn)).toEqual(liveColumns(none));
      expect(drawn.phenotype.faceMarking).toEqual(expect.any(String));
      const record = expectMasksReadAsLiveWords(drawn);
      expect(record.ordinaryWhite.provenance.kind).toBe('breedSeed');
      // Nothing dark was drawn for the other horse.
      expect(readAppearanceTendencyRecord(none.appearanceTendencies).state).toBe('quarantined');
    },
  );

  it('a foal created from two parents with blocks: every live column is the same', async () => {
    const sire = await pairedHorse(
      'sire',
      { ...adult, sex: 'Stallion' },
      'sire',
      seededTendencyRandom('sire', 'owPairedDark'),
    );
    const dam = await pairedHorse('dam', { ...adult, sex: 'Mare' }, 'dam', seededTendencyRandom('dam', 'owPairedDark'));
    const { drawn, none } = await bothArms('foal', {
      age: 0,
      dateOfBirth: birthDateForAge(0),
      sex: 'Filly',
      sireId: sire.id,
      damId: dam.id,
    });
    expect(liveColumns(drawn)).toEqual(liveColumns(none));
    expect(drawn.sireId).toBe(sire.id);
    const record = expectMasksReadAsLiveWords(drawn);
    expect(record.ordinaryWhite.provenance.kind).toBe('inherited');
    expect(readAppearanceTendencyRecord(none.appearanceTendencies).state).toBe('quarantined');
  });
});

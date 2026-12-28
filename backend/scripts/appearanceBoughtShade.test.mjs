/**
 * A bought coat shade counts as the horse's own (Equoria-li9s4.3, Q-DESK-1213):
 * foals take after it, not after the shade the horse was born with.
 *
 * Foals inherit from the hidden record, and three scripts fill or correct that
 * record from the coat a horse shows. So for a horse wearing a bought shade they
 * must store what they store for any horse of that shade, also when its birth
 * shade is kept and when its record is older than the purchase.
 *
 * Guards: the scripts already went by the shown coat when these were written.
 * Real database; every run is scoped to the horses this file creates.
 */

import { isDeepStrictEqual } from 'node:util';
import { describe, it, expect, beforeAll, afterEach } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { alignAppearanceShades } from './align-appearance-shades.mjs';
import { backfillAppearancePigment } from './backfill-appearance-pigment.mjs';
import { backfillAppearanceTendencies } from './backfill-appearance-tendencies.mjs';
import {
  buildNamedPigmentBlock,
  legacyPigmentEvidence,
  quarantinedPigmentBlock,
  realizedPigmentScoresOf,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const stamp = `boughtShadeTests${Date.now()}`;
const seed = `${stamp}seedOfThisFile`;
const ownedIds = [];
let morgan;

const bayGenes = { ...fixtureColor().colorGenotype, E_Extension: 'E/e', A_Agouti: 'A/a' };
const blackGenes = { ...bayGenes, A_Agouti: 'a/a' };
const chestnutGenes = { ...blackGenes, E_Extension: 'e/e' };

const coat = (colorName, shade = 'standard') => ({
  colorName,
  ...(shade !== null && { shade }),
  modifiers: { isSooty: false, hasPangare: false, isFlaxen: false, isRabicano: false },
  faceMarking: 'star',
});

const record = extra => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 500, sooty: 210, pangare: 220, flaxen: 230 },
  provenance: { kind: 'legacySeed' },
  problems: [],
  ...extra,
});
/** The hidden record a horse got at its birth, for the coat it was born with. */
const birthRecord = phenotype => record({ pigment: buildNamedPigmentBlock({ phenotype, rng: seededRng(7) }) });

const json = value => (value === null ? null : JSON.stringify(value));
const setRecord = (id, tendencies) =>
  prisma.$executeRaw`UPDATE horses SET "appearanceTendencies" = ${json(tendencies)}::jsonb WHERE id = ${id}`;

async function saveHorse({ colorGenotype = bayGenes, phenotype, tendencies, sireId = null, damId = null }) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}${ownedIds.length}`,
      sex: 'Mare',
      age: 4,
      breedId: morgan.id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  ownedIds.push(horse.id);
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${json(colorGenotype)}::jsonb, phenotype = ${json(phenotype)}::jsonb,
        "sireId" = ${sireId}::int, "damId" = ${damId}::int
    WHERE id = ${horse.id}
  `;
  await setRecord(horse.id, tendencies);
  return horse.id;
}

const show = (id, phenotype) => prisma.horse.update({ where: { id }, data: { phenotype } });
const recordOf = async id => (await prisma.horse.findUnique({ where: { id } })).appearanceTendencies;

/** What the coat change of a purchase leaves behind: the birth shade kept, the bought one shown. */
async function wearBought(id, colorName) {
  const { phenotype } = await prisma.horse.findUnique({ where: { id } });
  await prisma.horseBirthShade.create({
    data: { horseId: id, colorName: phenotype.colorName, shade: phenotype.shade ?? null },
  });
  await show(id, { ...phenotype, colorName, shade: 'standard' });
}

const runOf =
  script =>
  (horseIds, runSeed = seed) =>
    script({ horseIds, seed: runSeed, apply: true, log: () => {} });
const align = runOf(alignAppearanceShades);
const fillPigment = runOf(backfillAppearancePigment);
const fillTendencies = runOf(backfillAppearanceTendencies);

/** True when the hidden shade of a record is the one `phenotype` names. */
function isShadeOf({ pigment }, phenotype) {
  const scores = realizedPigmentScoresOf(pigment);
  const bounds = Object.entries(legacyPigmentEvidence({ phenotype }).bounds);
  expect(bounds).not.toHaveLength(0);
  return bounds.every(([axis, [low, high]]) => scores[axis] >= low && scores[axis] <= high);
}

beforeAll(async () => {
  morgan = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!morgan?.breedGeneticProfile?.appearanceTendencyMeans) {
    throw new Error('Morgan with appearanceTendencyMeans is missing; run npm run seed:breeds.');
  }
}, 60000);

afterEach(async () => {
  await prisma.horse.deleteMany({ where: { id: { in: ownedIds.splice(0) } } });
});

const purchases = [
  { born: coat('Golden Bay'), bought: 'Mahogany Bay' },
  { born: coat('Bay', 'honey'), bought: 'Copper Bay' },
  { born: coat('Liver Chestnut'), bought: 'Light Chestnut', colorGenotype: chestnutGenes },
  { born: coat('Nonfading Black'), bought: 'Fading Black', colorGenotype: blackGenes },
];

describe('a horse that bought another shade', () => {
  it.each(purchases)(
    'align-appearance-shades moves the birth record of a $born.colorName to the bought $bought',
    async ({ born, bought, colorGenotype }) => {
      const shown = coat(bought);
      const id = await saveHorse({ colorGenotype, phenotype: born, tendencies: birthRecord(born) });
      // As born, the record fits: nothing to correct.
      expect(await align([id])).toMatchObject({ scanned: 1, alreadyFits: 1, written: 0 });

      await wearBought(id, bought);
      expect(isShadeOf(await recordOf(id), shown)).toBe(false);
      expect(await align([id])).toMatchObject({ scanned: 1, written: 1, corrected: { pigment: 1 } });
      expect(isShadeOf(await recordOf(id), shown)).toBe(true);
      expect(await align([id])).toMatchObject({ scanned: 1, alreadyFits: 1, written: 0 });
    },
  );

  it.each(purchases)(
    'backfill-appearance-pigment gives a $born.colorName the record of any $bought',
    async ({ born, bought, colorGenotype }) => {
      const shown = coat(bought);
      const id = await saveHorse({ colorGenotype, phenotype: shown, tendencies: record() });
      await fillPigment([id]);
      const ofThatShade = await recordOf(id);
      expect(isShadeOf(ofThatShade, shown)).toBe(true);

      await show(id, born);
      await wearBought(id, bought);
      await setRecord(id, record());
      expect(await fillPigment([id])).toMatchObject({ scanned: 1, written: 1, seeded: 1 });
      expect(await recordOf(id)).toEqual(ofThatShade);
    },
  );

  // This script asks of the name only whether it is a chestnut, which no sold shade can
  // change. Two unlike names are the only way to see which of the two it reads.
  it('backfill-appearance-tendencies reads the shown name, not the kept one', async () => {
    const born = coat('Golden Bay');
    const shown = coat('Red Chestnut');
    const id = await saveHorse({ colorGenotype: chestnutGenes, phenotype: born, tendencies: null });

    /** What the script saves for this horse, as it looks now, into an empty record. */
    const fill = async runSeed => {
      await setRecord(id, null);
      const summary = await fillTendencies([id], runSeed);
      expect(summary).toMatchObject({ scanned: 1, seeded: 1, written: 1, failed: 0 });
      return { evidence: summary.evidence, saved: await recordOf(id) };
    };

    // Two names may draw the same record, depending on the seed and the horse's id. The
    // comparison below needs a seed for which this horse's two records differ.
    let runSeed;
    let ofBirthName;
    let ofShownName;
    for (let attempt = 0; attempt < 40; attempt++) {
      runSeed = `${seed}${attempt}`;
      await show(id, born);
      ofBirthName = await fill(runSeed);
      await show(id, shown);
      ofShownName = await fill(runSeed);
      if (!isDeepStrictEqual(ofShownName.saved, ofBirthName.saved)) {
        break;
      }
    }
    // Fails when no seed told the two names apart.
    expect(ofShownName.saved).not.toEqual(ofBirthName.saved);

    await show(id, born);
    await wearBought(id, shown.colorName);
    const bought = await fill(runSeed);
    expect(bought.evidence.flaxen).toEqual({ upper: 0, lower: 1, none: 0 });
    expect(bought.saved).toEqual(ofShownName.saved);
  });
});

describe('a foal of parents with a bought shade', () => {
  it('inherits what it would from parents that always had that shade, not from their birth shade', async () => {
    const waiting = record({
      pigment: quarantinedPigmentBlock('inherited', [
        { code: 'parentPigmentNotCurrent', parent: 'sire', state: 'missing' },
        { code: 'parentPigmentNotCurrent', parent: 'dam', state: 'missing' },
      ]),
    });
    const born = coat('Golden Bay');
    const sireId = await saveHorse({ phenotype: born, tendencies: record() });
    const damId = await saveHorse({ phenotype: born, tendencies: record() });
    const foalId = await saveHorse({ phenotype: coat('Blood Bay'), tendencies: waiting, sireId, damId });

    /** The foal's hidden record once its parents have theirs. */
    const foalRecord = async () => {
      await setRecord(sireId, record());
      await setRecord(damId, record());
      await setRecord(foalId, waiting);
      expect(await fillPigment([sireId, damId, foalId])).toMatchObject({ seeded: 2, lateInherited: 1 });
      return recordOf(foalId);
    };

    const ofBirthShade = await foalRecord();
    await show(sireId, coat('Mahogany Bay'));
    await show(damId, coat('Copper Bay'));
    const ofThatShade = await foalRecord();
    expect(ofThatShade).not.toEqual(ofBirthShade);

    await show(sireId, born);
    await show(damId, born);
    await wearBought(sireId, 'Mahogany Bay');
    await wearBought(damId, 'Copper Bay');
    expect(await foalRecord()).toEqual(ofThatShade);
  });
});

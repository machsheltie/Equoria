/**
 * appearanceGenomeNative.integration.test.mjs
 *
 * Equoria-8xxnf.11 acceptance (2): known cis haplotypes survive save/load and
 * transmission. A genome-native founder record and its verified legacy
 * projection are written to real horse rows in equoria_test, read back,
 * bred under the curated map, and the foal's record is written and read back
 * the same way. Every row is owned by this file and removed afterwards.
 * Equoria-aferp: a horse with a curl gene, which the old colour record has no
 * place for, is saved, read back and bred the same way.
 * Real database, real code, seeded RNG, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { buildGenomeNativeRecord, readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { breedFoalAppearanceGenome } from '../services/appearanceGenomeBreeding.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { buildFoundationHairBlock } from '../services/appearanceHairModel.mjs';
import { hairObservation } from '../services/appearanceHairPhenotype.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { compareAppearanceEquivalence } from '../services/appearanceLegacyEquivalence.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const stamp = `genomeNative_${Date.now()}`;
const ownedIds = [];

function call(variantId) {
  return { variantId, phaseQuality: 'STATISTICAL', ...registryCallRepresentation(variantId) };
}

function founderGenome(sexChromosomes, eca3) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes });
  genome.migrationProvenance = 'founderGenerated';
  genome.chromosomes.ECA3 = {
    copies: eca3.map((ids, i) => ({ copyId: 'AB'[i], phasedVariants: ids.map(call) })),
    unphasedCalls: [],
    phaseResolution: 'RESOLVED',
  };
  return genome;
}

/** Writes a genome-native record and its projection to a new owned horse row. */
async function saveHorse(label, sex, genome) {
  const built = buildGenomeNativeRecord(genome);
  expect(built.status).toBe('built');
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}_${label}`,
      sex,
      age: 4,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  ownedIds.push(horse.id);
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${JSON.stringify(built.colorGenotype)}::jsonb,
        "appearanceGenome" = ${JSON.stringify(built.record)}::jsonb
    WHERE id = ${horse.id}
  `;
  return horse.id;
}

async function loadHorse(id) {
  const [row] = await prisma.$queryRaw`
    SELECT sex, "colorGenotype", "appearanceGenome" FROM horses WHERE id = ${id}
  `;
  return row;
}

afterAll(async () => {
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: ownedIds } } });
  expect(count).toBe(ownedIds.length);
});

describe('genome-native records in the database', () => {
  it('keep the W20+W22 and W32+W35 cis haplotypes through save, load, breeding and save again', async () => {
    const sireId = await saveHorse(
      'sire',
      'Stallion',
      founderGenome('XY', [
        ['KIT_W20', 'KIT_W22'],
        ['MC1R_e', 'KIT_TO'],
      ]),
    );
    const damId = await saveHorse('dam', 'Mare', founderGenome('XX', [['KIT_W32', 'KIT_W35'], ['MC1R_e']]));

    const loaded = {};
    for (const [role, id] of [
      ['sire', sireId],
      ['dam', damId],
    ]) {
      const row = await loadHorse(id);
      const read = readAppearanceGenomeRecord(row.appearanceGenome, row);
      expect(read.state).toBe('current');
      loaded[role] = read.record.genome;
    }
    const sireCopies = loaded.sire.chromosomes.ECA3.copies.map(c => c.phasedVariants.map(v => v.variantId));
    expect(sireCopies).toEqual([
      ['KIT_W20', 'KIT_W22'],
      ['MC1R_e', 'KIT_TO'],
    ]);

    const rng = seededRng(811);
    let haplotypeFoals = 0;
    for (let i = 0; i < 400; i++) {
      const foal = breedFoalAppearanceGenome({
        sireGenome: loaded.sire,
        damGenome: loaded.dam,
        foalSex: 'Filly',
        rng,
        mode: linkageModes.phasedMap,
      });
      expect(foal.status).toBe('bred');
      for (const copy of foal.genome.chromosomes.ECA3?.copies ?? []) {
        const has = id => copy.phasedVariants.some(v => v.variantId === id);
        expect(has('KIT_W20')).toBe(has('KIT_W22'));
        expect(has('KIT_W32')).toBe(has('KIT_W35'));
        haplotypeFoals += has('KIT_W20') ? 1 : 0;
      }
      if (i === 0) {
        const foalId = await saveHorse('foal', 'Filly', foal.genome);
        const row = await loadHorse(foalId);
        const read = readAppearanceGenomeRecord(row.appearanceGenome, row);
        expect(read.state).toBe('current');
        expect(read.record.genome).toEqual(foal.genome);
        const compared = compareAppearanceEquivalence(row);
        expect(compared.status).toBe('compared');
        expect(compared.channels.filter(c => c.outcome === 'unexpectedMismatch')).toEqual([]);
      }
    }
    expect(haplotypeFoals).toBeGreaterThan(100);
  }, 60000);

  it('save, read back and breed a curly American Bashkir Curly founder (Equoria-aferp)', async () => {
    const file = 'American Bashkir Curly.txt';
    const { name, profile } = parseBreedSourceFile(
      readFileSync(new URL(`../../../data/breeds/${file}`, import.meta.url), 'utf8'),
      file,
    );
    const curls = genome =>
      (genome.chromosomes.ECA11?.copies ?? []).flatMap(c => c.phasedVariants.map(v => v.variantId));
    /** The first seeded founder with this many curl gene copies. */
    const founderWithCurls = (sex, copies) => {
      const rng = seededRng(1013);
      for (let i = 0; i < 200; i++) {
        const founder = generateFounderAppearanceGenome({ breedName: name, breedGeneticProfile: profile, sex, rng });
        expect(founder.status).toBe('generated');
        if (curls(founder.genome).length === copies) {
          return founder.genome;
        }
      }
      throw new Error(`no founder with ${copies} curl copies`);
    };
    /** What the saved row says about the horse: its genome and its coat texture. */
    const readBack = async id => {
      const row = await loadHorse(id);
      const read = readAppearanceGenomeRecord(row.appearanceGenome, row);
      expect(read.state).toBe('current');
      const resolved = resolveAppearanceGenome(row.appearanceGenome, row);
      expect(resolved.status).toBe('resolved');
      const { coatTexture } = hairObservation({
        hairBlock: buildFoundationHairBlock({ rng: () => 0.5 }),
        interpretation: resolved.interpretation,
      });
      return { genome: read.record.genome, coatTexture };
    };

    const sireGenome = founderWithCurls('Stallion', 1);
    const damGenome = founderWithCurls('Mare', 0);
    const sire = await readBack(await saveHorse('curlySire', 'Stallion', sireGenome));
    const dam = await readBack(await saveHorse('straightDam', 'Mare', damGenome));
    expect(sire).toEqual({ genome: sireGenome, coatTexture: 'curly' });
    expect(dam).toEqual({ genome: damGenome, coatTexture: 'straight' });

    const rng = seededRng(1014);
    const foals = {};
    for (let i = 0; i < 100 && !(foals.curly && foals.straight); i++) {
      const foal = breedFoalAppearanceGenome({
        sireGenome: sire.genome,
        damGenome: dam.genome,
        foalSex: 'Filly',
        rng,
        mode: linkageModes.phasedMap,
      });
      expect(foal.status).toBe('bred');
      foals[curls(foal.genome).length > 0 ? 'curly' : 'straight'] ??= foal.genome;
    }
    expect(Object.keys(foals).sort()).toEqual(['curly', 'straight']);
    expect(curls(foals.curly)).toEqual(curls(sireGenome));
    for (const [coatTexture, genome] of Object.entries(foals)) {
      const saved = await readBack(await saveHorse(`${coatTexture}Foal`, 'Filly', genome));
      expect(saved).toEqual({ genome, coatTexture });
    }
  }, 60000);
});

/**
 * recolorStarterHorses.test.mjs (Equoria-wvdya)
 *
 * Unit coverage for the recolor scoping predicate. NO MOCKS; isDefaultSignature
 * is pure (string-map in, boolean out). The run over stored starters is checked on
 * real rows of this file only (Equoria-yew2m); importing the script runs nothing.
 *
 * The scoping guarantee this protects: only TRUE all-default (all-Bay) starter
 * genotypes are recolored; any starter a tester/user already gave real color is
 * left untouched (CLAUDE.md Rule 2 — never overwrite real data).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { isDefaultSignature, recoloredStarter, recolorStarterHorses } from './recolor-starter-horses.mjs';
import { createBarrierClient, raceBehindLock } from '../__tests__/helpers/rowLockBarrier.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { markOf, thirteenNames } from '../modules/horses/__tests__/leopardSpellings.mjs';
import { oneCopyRolls, rollsThenSeeded } from '../modules/horses/__tests__/chosenCoatRolls.mjs';
import {
  genesWith,
  oneCopySpellings,
  storedCoat,
  storeHorses,
} from '../modules/horses/__tests__/leopardStoredCoats.mjs';
import { genericDefaults } from '../modules/horses/services/genotypeGenerationService.mjs';

// The 17-locus all-Bay signature a legacy "First Horse" carries (pre-color-system
// mint: fixed genericDefaults, missing the .1 Prl/BR1 loci).
const legacyAllBay = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
};

describe('recolor-starter-horses isDefaultSignature (Equoria-wvdya)', () => {
  it('matches the legacy 17-locus all-Bay starter signature (will be recolored)', () => {
    expect(isDefaultSignature(legacyAllBay)).toBe(true);
  });

  it('matches a full current 19-locus default signature', () => {
    expect(isDefaultSignature({ ...genericDefaults })).toBe(true);
  });

  it('SENTINEL: a starter with real color is NOT recolored (customization preserved)', () => {
    expect(isDefaultSignature({ ...legacyAllBay, E_Extension: 'e/e' })).toBe(false); // chestnut
    expect(isDefaultSignature({ ...legacyAllBay, Cr_Cream: 'Cr/n' })).toBe(false); // buckskin
    expect(isDefaultSignature({ ...legacyAllBay, G_Gray: 'G/g' })).toBe(false); // gray
  });

  it('SENTINEL: a non-default value on a newly-added locus disqualifies', () => {
    expect(isDefaultSignature({ ...legacyAllBay, Prl_Pearl: 'prl/prl' })).toBe(false);
    expect(isDefaultSignature({ ...legacyAllBay, BR1_Brindle1: 'br1/n' })).toBe(false);
  });

  it('returns false for null / non-object / array genotypes', () => {
    expect(isDefaultSignature(null)).toBe(false);
    expect(isDefaultSignature('E/e')).toBe(false);
    expect(isDefaultSignature([])).toBe(false);
  });
});

describe('recoloredStarter (Q-DESK-1252, Equoria-2shnm)', () => {
  it('gives a leopard starter only a pattern its genes allow, as every new horse', () => {
    const oneCopyOnly = ['Blanket', 'Leopard'];
    const twoCopiesOnly = ['Snowcap', 'Fewspot Leopard'];
    const rng = seededRng(20281230);
    const wrong = [];
    const met = new Set();
    for (let i = 0; i < 20000; i++) {
      const { colorGenotype, phenotype } = recoloredStarter('Mare', rng);
      const copies = { 'LP/lp': 1, 'LP/LP': 2 }[colorGenotype.LP_LeopardComplex];
      if (!copies || phenotype.isGrey || phenotype.isWhite || phenotype.isBrindle) {
        continue;
      }
      met.add(phenotype.colorName);
      if ((copies === 1 ? twoCopiesOnly : oneCopyOnly).includes(phenotype.colorName)) {
        wrong.push([copies, phenotype.colorName]);
      }
    }
    expect(wrong).toEqual([]);
    expect([...met]).toEqual(expect.arrayContaining(oneCopyOnly));
  });

  // Equoria-2kyao, owner ruling Q-DESK-1284 A: Near Leopard and Peacock Leopard are for new horses only, and a repair is
  // for a horse that is here already.
  it('never gives a new leopard name: every roll gives the coat it gave before those names', () => {
    const { rolls } = oneCopyRolls(null);
    // With PATN1 the last 80 of 100 rolls are Leopard's.
    for (let i = 0; i < 400; i++) {
      const nameRoll = 0.2 + ((i + 0.5) / 400) * 0.8;
      const { phenotype } = recoloredStarter('Mare', rollsThenSeeded([...rolls, nameRoll], i));
      expect([nameRoll, phenotype.colorName]).toEqual([nameRoll, 'Leopard']);
    }
    // The mark of 20,000 whole coats, written down from commit a235d11bb, before the names.
    const rng = seededRng(20281230);
    const coats = Array.from({ length: 20000 }, () => recoloredStarter('Mare', rng).phenotype);
    expect(markOf(coats)).toBe('e11e9224f463baf0');
  });

  it('keeps the genes, the genome and the markings of one horse together', () => {
    const { colorGenotype, phenotype, appearanceGenome } = recoloredStarter('Mare', seededRng(20281231));
    expect(Object.keys(colorGenotype).length).toBeGreaterThan(0);
    expect(appearanceGenome).toBeTruthy();
    expect(phenotype).toEqual(
      expect.objectContaining({ colorName: expect.any(String), faceMarking: expect.any(String) }),
    );
  });
});

describe('recolorStarterHorses on stored starters (Equoria-yew2m, plan R3)', () => {
  const stamp = `yew2m${Date.now()}`;
  const starter = (i, phenotype, colorGenotype) => ({
    name: `${stamp}n${i}'s First Horse`,
    phenotype,
    colorGenotype,
    breedless: true,
  });
  // The old all-Bay starters the script is for: the old name, or no coat at all, with untouched genes.
  const recolored = [
    [storedCoat('Bay', { isAppaloosa: false }), legacyAllBay],
    [null, legacyAllBay],
  ];
  const kept = [
    // A name she has now, whatever its genes say.
    ...thirteenNames.map(colorName => [storedCoat(colorName), legacyAllBay]),
    ...['Standard Bay', 'Steel Grey', 'Dominant White'].map(colorName => [storedCoat(colorName), legacyAllBay]),
    ...oneCopySpellings.flatMap(LP_LeopardComplex =>
      [...thirteenNames, 'Bay', 'Steel Grey', 'Dominant White'].map(colorName => [
        storedCoat(colorName),
        genesWith({ LP_LeopardComplex }),
      ]),
    ),
  ];
  const barrierClient = createBarrierClient();
  let horses;
  let raced;

  beforeAll(async () => {
    await barrierClient.$connect();
    horses = await storeHorses(
      stamp,
      [...recolored, ...kept].map(([phenotype, genes], i) => starter(i, phenotype, genes)),
    );
    raced = await storeHorses(stamp, [starter('raced', ...recolored[0]), starter('racedGenes', ...recolored[0])]);
  }, 60000);
  afterAll(async () => {
    await barrierClient.$disconnect();
    expect(await horses?.remove()).toBe(recolored.length + kept.length);
    expect(await raced?.remove()).toBe(2);
  });

  const run = (options = {}) => recolorStarterHorses({ horseIds: horses.ids, log: () => {}, ...options });

  it('colors only the old Bay and the coatless ones, and a second run changes nothing', async () => {
    const before = await horses.read();
    expect(await run({ dryRun: true })).toMatchObject({ recolored: 2 });
    expect(await horses.read()).toEqual(before);

    expect(await run()).toMatchObject({ recolored: 2, skippedChanged: 0, failed: 0 });
    const after = await horses.read();
    expect(after.slice(2)).toEqual(before.slice(2));
    for (const { phenotype, appearanceGenome } of after.slice(0, 2)) {
      expect(phenotype.colorName).toEqual(expect.any(String));
      expect(phenotype.colorName).not.toBe('Bay');
      expect(appearanceGenome).toBeTruthy();
    }

    expect(await run()).toMatchObject({ recolored: 0, skippedChanged: 0, failed: 0 });
    expect(await horses.read()).toEqual(after);
  }, 60000);

  it('gives a leopard starter the name Leopard, never a new one (Equoria-2kyao)', async () => {
    const { rolls } = oneCopyRolls(null);
    const cases = recolored.flatMap(old => [0.5, 0.85, 0.98].map(nameRoll => [old, nameRoll]));
    const starters = await storeHorses(
      stamp,
      cases.map(([old], i) => starter(`leopard${i}`, ...old)),
    );
    try {
      for (const [i, [, nameRoll]] of cases.entries()) {
        const rng = rollsThenSeeded([...rolls, nameRoll], i);
        const result = await recolorStarterHorses({ horseIds: [starters.ids[i]], rng, log: () => {} });
        expect(result).toMatchObject({ recolored: 1, failed: 0 });
      }
      const names = (await starters.read()).map(({ phenotype }) => phenotype.colorName);
      expect(names).toEqual(cases.map(() => 'Leopard'));
    } finally {
      expect(await starters.remove()).toBe(cases.length);
    }
  }, 60000);

  const changedCoat = storedCoat('Copper Bay', { isAppaloosa: false });
  const changedGenes = genesWith({ LP_LeopardComplex: 'LP/lp' });

  it.each([
    ['coat', 0, { phenotype: changedCoat }],
    ['genes', 1, { colorGenotype: changedGenes }],
  ])(
    'leaves a starter whose %s changed since it was read',
    async (what, i, changed) => {
      const id = raced.ids[i];
      const change = tx =>
        what === 'coat'
          ? tx.horse.update({ where: { id }, data: { phenotype: changedCoat } })
          : tx.horse.update({ where: { id }, data: { colorGenotype: changedGenes } });
      const [result] = await raceBehindLock(barrierClient, change, [
        () => recolorStarterHorses({ horseIds: [id], log: () => {} }),
      ]);
      expect(result).toMatchObject({ recolored: 0, skippedChanged: 1, failed: 0 });
      expect(await prisma.horse.findUnique({ where: { id } })).toMatchObject(changed);
    },
    60000,
  );
});

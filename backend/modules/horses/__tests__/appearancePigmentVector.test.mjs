/**
 * Equoria-8xxnf.12: the dark continuous pigment vector and its dilution
 * channel transforms. Real legacy genotypes go through the real genome record
 * and molecular resolver; nothing is mocked. Scientific acceptance (each
 * dilution acts on the channels it acts on in horses), counterfactual
 * equivalence (a cryptic or absent effect leaves the vector unchanged), the
 * owner's rulings (q395 nd1 is not dun; appearance only, q410) and the
 * not-live guard. Pure; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { buildBreedSeedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { pigmentScorePerLatent, pigmentTraits } from '../services/appearancePigmentModel.mjs';
import { realizedPigmentScoresOf } from '../services/appearancePigmentRecord.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';
import { familyShadeNames } from '../services/coatColorNaming.mjs';
import {
  pigmentVectorChannels,
  pigmentVectorVersion,
  resolvePigmentVector,
} from '../services/appearancePigmentVector.mjs';

const base = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const chestnut = { E_Extension: 'e/e' };
const black = { A_Agouti: 'a/a' };

function interpretationOf(overrides) {
  const genotype = { ...base, ...overrides };
  const resolved = resolveAppearanceGenome(buildAppearanceGenomeRecord(genotype, 'Mare'), {
    colorGenotype: genotype,
    sex: 'Mare',
  });
  expect(resolved.status).toBe('resolved');
  return resolved.interpretation;
}

const neutralScores = {
  pheomelaninDepth: 500,
  pheomelaninHue: 500,
  pigmentSaturation: 500,
  eumelaninDepth: 500,
  maneTailContrast: 500,
};
const vectorOf = (overrides, inputs = {}) =>
  resolvePigmentVector(interpretationOf(overrides), {
    scores: neutralScores,
    bayBlackDistribution: 500,
    ...inputs,
  });

/** The visible intensities of one vector: what an observer sees in each channel. */
const visible = ({ birth }) => ({
  redBody: birth.redHair.present ? birth.redHair.bodyIntensity : null,
  redPoints: birth.redHair.present ? birth.redHair.pointIntensity : null,
  blackBody: birth.blackHair.present ? birth.blackHair.bodyIntensity : null,
  blackPoints: birth.blackHair.present ? birth.blackHair.pointIntensity : null,
  skin: birth.skin.pigmentation,
  skinMottled: birth.skin.mottled,
  iris: birth.iris.pigmentation,
  irisAmber: birth.iris.amber,
  primitiveMarks: birth.primitiveMarks,
});

describe('a typed, versioned vector (acceptance 1)', () => {
  it('carries red depth/hue, black depth/distribution, saturation, skin, iris and mane-tail contrast', () => {
    const vector = resolvePigmentVector(interpretationOf({}), {
      scores: {
        ...neutralScores,
        pheomelaninDepth: 720,
        pheomelaninHue: 310,
        pigmentSaturation: 640,
        eumelaninDepth: 880,
        maneTailContrast: 150,
      },
      bayBlackDistribution: 260,
    });
    expect(vector.status).toBe('resolved');
    expect(vector.vectorVersion).toBe(pigmentVectorVersion);
    expect(pigmentVectorChannels).toEqual(['redHair', 'blackHair', 'skin', 'iris', 'maneTail']);
    expect(Object.keys(vector.birth).sort()).toEqual([...pigmentVectorChannels, 'primitiveMarks'].sort());
    expect(vector.birth.redHair).toMatchObject({ present: true, depth: 720, hue: 310, saturation: 640 });
    expect(vector.birth.blackHair).toMatchObject({ present: true, depth: 880, distribution: 260 });
    expect(vector.birth.skin).toEqual({ pigmentation: 1, mottled: false });
    expect(vector.birth.iris).toEqual({ pigmentation: 1, amber: false });
    expect(vector.birth.maneTail).toMatchObject({ contrast: 150, hair: 'black' });
  });

  it('a chestnut has no black hair; a black has black hair on the whole body and no red', () => {
    expect(vectorOf(chestnut).birth.blackHair.present).toBe(false);
    expect(vectorOf(chestnut).birth.maneTail.hair).toBe('red');
    expect(vectorOf(black).birth.redHair.present).toBe(false);
    expect(vectorOf(black).birth.blackHair.distribution).toBe(1000);
  });

  it('missing or out-of-range scores fall back to the neutral 500, never invented', () => {
    const vector = resolvePigmentVector(interpretationOf({}), {
      scores: { pheomelaninDepth: 'x', eumelaninDepth: 4000 },
    });
    expect(vector.birth.redHair.depth).toBe(500);
    expect(vector.birth.blackHair.depth).toBe(1000);
    expect(vector.birth.blackHair.distribution).toBe(500);
  });

  it('an interpretation without a base family is rejected, never guessed', () => {
    expect(resolvePigmentVector(null).status).toBe('rejected');
    expect(resolvePigmentVector({ basePigment: { family: null } }).status).toBe('rejected');
  });
});

describe('each dilution transforms only its own channels (acceptance 2, scientific)', () => {
  it('single cream dilutes red hair only: bay body lightens, black points and eyes stay', () => {
    const bay = visible(vectorOf({}));
    const buckskin = visible(vectorOf({ Cr_Cream: 'Cr/n' }));
    expect(buckskin.redBody).toBeLessThan(bay.redBody);
    expect(buckskin.redPoints).toBeLessThan(bay.redPoints);
    expect(buckskin.blackBody).toBe(bay.blackBody);
    expect(buckskin.blackPoints).toBe(bay.blackPoints);
    expect(buckskin.skin).toBe(1);
    expect(buckskin.iris).toBe(1);
  });

  it('double cream dilutes red and black hair, pinks the skin and blues the eyes', () => {
    const single = visible(vectorOf({ Cr_Cream: 'Cr/n' }));
    const double = visible(vectorOf({ Cr_Cream: 'Cr/Cr' }));
    expect(double.redBody).toBeLessThan(single.redBody);
    expect(double.blackPoints).toBeLessThan(single.blackPoints);
    expect(double.skin).toBeLessThan(0.5);
    expect(double.iris).toBeLessThan(0.5);
  });

  it('champagne dilutes both hair pigments, mottles the skin and ambers the eyes', () => {
    const plain = visible(vectorOf({}));
    const champagne = visible(vectorOf({ Ch_Champagne: 'Ch/n' }));
    expect(champagne.redBody).toBeLessThan(plain.redBody);
    expect(champagne.blackBody).toBeLessThan(plain.blackBody);
    expect(champagne.skinMottled).toBe(true);
    expect(champagne.irisAmber).toBe(true);
    expect(champagne.skin).toBeLessThan(1);
  });

  it('true dun lightens the body only; points keep full pigment and primitive marks show', () => {
    const plain = visible(vectorOf({}));
    const dun = visible(vectorOf({ D_Dun: 'D/nd2' }));
    expect(dun.redBody).toBeLessThan(plain.redBody);
    expect(dun.blackBody).toBeLessThan(plain.blackBody);
    expect(dun.redPoints).toBe(plain.redPoints);
    expect(dun.blackPoints).toBe(plain.blackPoints);
    expect(dun.primitiveMarks).toBe('dun');
    expect(dun.skin).toBe(1);
  });

  it('silver dilutes black hair, most of all in the mane and tail, and never red hair', () => {
    const plain = visible(vectorOf(black));
    const silver = visible(vectorOf({ ...black, Z_Silver: 'Z/n' }));
    expect(silver.blackBody).toBeLessThan(plain.blackBody);
    expect(silver.blackPoints).toBeLessThan(silver.blackBody);
    const bayPlain = visible(vectorOf({}));
    const baySilver = visible(vectorOf({ Z_Silver: 'Z/n' }));
    expect(baySilver.redBody).toBe(bayPlain.redBody);
  });

  it('mushroom (two copies) dilutes red hair only', () => {
    const plain = visible(vectorOf(chestnut));
    const mushroom = visible(vectorOf({ ...chestnut, MFSD12_Mushroom: 'Mu/Mu' }));
    expect(mushroom.redBody).toBeLessThan(plain.redBody);
    expect(mushroom.skin).toBe(1);
    expect(mushroom.iris).toBe(1);
    expect(visible(vectorOf({ ...chestnut, MFSD12_Mushroom: 'Mu/N' }))).toEqual(plain);
  });

  it('two pearls dilute the hair, skin and eyes; one pearl alone is carried', () => {
    const plain = visible(vectorOf(chestnut));
    const pearl = visible(vectorOf({ ...chestnut, Prl_Pearl: 'prl/prl' }));
    expect(pearl.redBody).toBeLessThan(plain.redBody);
    expect(pearl.skin).toBeLessThan(1);
    expect(pearl.iris).toBeLessThan(1);
    const carrier = vectorOf({ ...chestnut, Prl_Pearl: 'prl/n' });
    expect(visible(carrier)).toEqual(plain);
    expect(carrier.carriedDilutions).toContain('pearl');
  });

  it('two snowdrops dilute like double cream; sunshine is flagged research-only', () => {
    const snowdrop = vectorOf({ ...chestnut, Sdp_Snowdrop: 'sdp/sdp', Sun_Sunshine: 'n/n' });
    expect(visible(snowdrop).redBody).toBeLessThan(0.3);
    expect(visible(snowdrop).iris).toBeLessThan(0.5);
    const sunshine = vectorOf({ ...chestnut, Sdp_Snowdrop: 'n/n', Sun_Sunshine: 'sun/sun' });
    expect(visible(sunshine).redBody).toBeLessThan(1);
    expect(sunshine.transforms.filter(entry => entry.dilution === 'sunshine').every(entry => entry.researchOnly)).toBe(
      true,
    );
    expect(snowdrop.transforms.some(entry => entry.researchOnly)).toBe(false);
  });

  it('dilutions compose by channel: order never matters and the product is exact', () => {
    const vector = vectorOf({ Cr_Cream: 'Cr/n', D_Dun: 'D/nd2', Ch_Champagne: 'Ch/n' });
    const product = vector.transforms
      .filter(entry => entry.channel === 'redHair' && entry.part === 'body')
      .reduce((total, entry) => total * entry.factor, 1);
    expect(vector.birth.redHair.bodyIntensity).toBeCloseTo(product, 4);
    expect(vector.expressedDilutions).toEqual(['champagne', 'cream', 'trueDun']);
  });
});

describe('phase-aware compounds (acceptance 2)', () => {
  it('cream with a pearl of unknown phase: the certain single cream applies, the compound waits on phase', () => {
    const vector = vectorOf({ ...chestnut, Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' });
    expect(visible(vector)).toEqual(visible(vectorOf({ ...chestnut, Cr_Cream: 'Cr/n' })));
    expect(vector.phaseDependentDilutions).toEqual(['creamPearl']);
  });

  it('a trans cream-pearl compound (as the resolver reports a phased one) expresses', () => {
    const interpretation = interpretationOf({ ...chestnut, Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' });
    interpretation.dilutions.pearl = { copies: 1, expression: 'expressed', compoundWithCream: 'trans' };
    const compound = resolvePigmentVector(interpretation, { scores: neutralScores });
    const single = visible(vectorOf({ ...chestnut, Cr_Cream: 'Cr/n' }));
    expect(compound.expressedDilutions).toContain('creamPearl');
    expect(visible(compound).redBody).toBeLessThan(single.redBody);
    expect(visible(compound).iris).toBeLessThan(1);
    expect(compound.phaseDependentDilutions).toEqual([]);
  });

  it('one snowdrop and one sunshine of unknown phase change nothing yet and are reported', () => {
    const vector = vectorOf({ ...chestnut, Sdp_Snowdrop: 'sdp/n', Sun_Sunshine: 'sun/n' });
    expect(visible(vector)).toEqual(visible(vectorOf(chestnut)));
    expect(vector.phaseDependentDilutions).toEqual(['snowdropSunshine']);
  });
});

describe('nd1 and cryptic dilutions (acceptance 3)', () => {
  it('nd1 never dilutes: only faint primitive marks (owner q395)', () => {
    for (const family of [{}, chestnut, black]) {
      const plain = visible(vectorOf(family));
      const nd1 = visible(vectorOf({ ...family, D_Dun: 'nd1/nd2' }));
      expect({ ...nd1, primitiveMarks: plain.primitiveMarks }).toEqual(plain);
      expect(nd1.primitiveMarks).toBe('nonDunPrimitive');
      expect(visible(vectorOf({ ...family, D_Dun: 'nd1/nd1' })).redBody).toBe(plain.redBody);
    }
  });

  it('single cream on a black stays cryptic: the black looks black (smoky black)', () => {
    const vector = vectorOf({ ...black, Cr_Cream: 'Cr/n' });
    expect(visible(vector)).toEqual(visible(vectorOf(black)));
    expect(vector.crypticDilutions).toEqual(['cream']);
    expect(vector.expressedDilutions).toEqual([]);
  });

  it('silver on a chestnut and mushroom on a black are cryptic too', () => {
    expect(vectorOf({ ...chestnut, Z_Silver: 'Z/n' }).crypticDilutions).toEqual(['silver']);
    expect(vectorOf({ ...black, MFSD12_Mushroom: 'Mu/Mu' }).crypticDilutions).toEqual(['mushroom']);
  });
});

describe('compound class is read off the final phenotype (acceptance 4)', () => {
  it('names only the dilutions that change a visible channel, after the base family', () => {
    expect(vectorOf({ Cr_Cream: 'Cr/n', D_Dun: 'D/nd2' }).dilutionClass).toBe('bay+cream+trueDun');
    expect(vectorOf({ ...black, Cr_Cream: 'Cr/n' }).dilutionClass).toBe('black');
    expect(vectorOf({ ...chestnut, Z_Silver: 'Z/n', D_Dun: 'nd1/nd2' }).dilutionClass).toBe('red');
  });

  it('no inheritance or breeding module reads the vector or the class (static check)', () => {
    const servicesDir = resolve(dirname(fileURLToPath(import.meta.url)), '../services');
    for (const file of [
      'appearanceMeiosis.mjs',
      'appearanceGenomeBreeding.mjs',
      'appearancePigmentModel.mjs',
      'appearancePigmentRecord.mjs',
      'appearancePigmentConditionedDraw.mjs',
      'appearanceTendencyModel.mjs',
      'appearanceTendencyRecord.mjs',
      'breedingColorInheritanceService.mjs',
    ]) {
      const source = readFileSync(join(servicesDir, file), 'utf8');
      expect([file, /appearancePigmentVector|dilutionClass/.test(source)]).toEqual([file, false]);
    }
  });
});

describe('hidden birth color beneath gray, roan, LP and white', () => {
  it('overlays are reported but never change the birth vector (counterfactual)', () => {
    const plain = vectorOf({ Cr_Cream: 'Cr/n' });
    for (const [overlay, overrides] of [
      ['gray', { G_Gray: 'G/g' }],
      ['classicRoan', { Rn_Roan: 'Rn/rn' }],
      ['leopardComplex', { LP_LeopardComplex: 'LP/lp' }],
      ['dominantWhite', { W_DominantWhite: 'W5/w' }],
      ['tobiano', { TO_Tobiano: 'TO/to' }],
    ]) {
      const masked = vectorOf({ Cr_Cream: 'Cr/n', ...overrides });
      expect(masked.birth).toEqual(plain.birth);
      expect(masked.dilutionClass).toBe(plain.dilutionClass);
      expect(masked.overlays).toEqual([overlay]);
    }
    expect(plain.overlays).toEqual([]);
  });
});

/** A current tendency record whose pigment realizes exactly the given scores. */
function recordWith(scores, bayBlackDistribution) {
  const means = {
    modelVersion: 1,
    bayBlackDistribution: { value: bayBlackDistribution, status: 'derived' },
    sooty: { value: 100, status: 'derived' },
    pangare: { value: 100, status: 'derived' },
    flaxen: { value: 100, status: 'derived' },
  };
  const record = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng: () => 0.5 });
  const latent = (score, trait) => Math.round(((score - 500) / pigmentScorePerLatent(trait)) * 10000) / 10000;
  const target = { ...Object.fromEntries(pigmentTraits.map(trait => [trait, 500])), ...scores };
  record.pigment.breedingValues = Object.fromEntries(pigmentTraits.map(trait => [trait, 0]));
  record.pigment.residuals = Object.fromEntries(pigmentTraits.map(trait => [trait, latent(target[trait], trait)]));
  expect(realizedPigmentScoresOf(record.pigment)).toEqual(target);
  expect(record.values.bayBlackDistribution).toBe(bayBlackDistribution);
  return record;
}

describe('owner-approved shade labels stay reachable from the vector (acceptance 5)', () => {
  // Bay and Seal Brown share the bay genotype; black distribution separates them.
  const genotypes = [
    [{}, [100, 500, 800, 950]],
    [chestnut, [500]],
    [black, [500]],
    [{ ...chestnut, Cr_Cream: 'Cr/n' }, [500]],
    [{ Cr_Cream: 'Cr/n' }, [500]],
    // Seal Buckskin became a shade family (owner ruling 2026-12-22, Equoria-j6cg4; authorises this change). Known gap:
    // this not-live naming still calls a seal brown without cream Sealskin, and never one with cream. That must be
    // fixed before it goes live (noted on Equoria-8xxnf.4).
    [{ A_Agouti: 'At/a', Cr_Cream: 'Cr/n' }, [800, 950]],
  ];

  it('every label of the six families is named from some stored vector, and the name reads the vector', () => {
    const reached = Object.fromEntries(Object.keys(familyShadeNames).map(family => [family, new Set()]));
    for (const [overrides, distributions] of genotypes) {
      const genotype = { ...base, ...overrides };
      for (const distribution of distributions) {
        for (const depth of [100, 300, 500, 650, 800, 950]) {
          for (const saturation of [100, 500, 900]) {
            for (const eumelanin of [100, 500, 900]) {
              for (const sunFade of [100, 900]) {
                const scores = {
                  pheomelaninDepth: depth,
                  pigmentSaturation: saturation,
                  eumelaninDepth: eumelanin,
                  sunFadeLiability: sunFade,
                };
                const named = resolveMolecularPhenotypeName(
                  buildAppearanceGenomeRecord(genotype, 'Mare'),
                  { colorGenotype: genotype, sex: 'Mare' },
                  recordWith(scores, distribution),
                );
                expect(named.status).toBe('resolved');
                const { phenotype } = named;
                expect(phenotype.pigmentVector.birth.redHair.depth).toBe(depth);
                expect(phenotype.pigmentVector.birth.blackHair.depth).toBe(eumelanin);
                expect(phenotype.continuousAxes).toEqual({
                  pheomelaninDepth: phenotype.pigmentVector.birth.redHair.depth,
                  saturation: phenotype.pigmentVector.birth.redHair.saturation,
                  eumelaninDepth: phenotype.pigmentVector.birth.blackHair.depth,
                });
                for (const family of Object.keys(familyShadeNames)) {
                  if (Object.values(familyShadeNames[family]).flat().includes(phenotype.underlyingColorName)) {
                    reached[family].add(phenotype.underlyingColorName);
                  }
                }
              }
            }
          }
        }
      }
    }
    for (const [family, shades] of Object.entries(familyShadeNames)) {
      expect([family, [...reached[family]].sort()]).toEqual([
        family,
        [...new Set(Object.values(shades).flat())].sort(),
      ]);
    }
  });
});

describe('the pigment vector is never on a live path', () => {
  const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const skipped = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);
  const productionFiles = dir =>
    readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return skipped.has(entry.name) ? [] : productionFiles(path);
      }
      return /\.(mjs|js|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
    });

  it('only the dark naming imports it, and the horses barrel exports none of it', async () => {
    const files = productionFiles(backendDir);
    expect(files.map(file => relative(backendDir, file).split(sep).join('/'))).toContain('app.mjs');
    const importers = files
      .filter(file => readFileSync(file, 'utf8').includes('appearancePigmentVector'))
      .map(file => relative(backendDir, file).split(sep).join('/'))
      .sort();
    expect(importers).toEqual([
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      'modules/horses/services/appearancePigmentVector.mjs',
    ]);
    const barrel = await import('../index.mjs');
    for (const name of ['resolvePigmentVector', 'pigmentVectorVersion', 'pigmentVectorChannels']) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});

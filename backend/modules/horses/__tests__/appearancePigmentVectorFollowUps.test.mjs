/**
 * Equoria-8xxnf.28: follow-ups from the 8xxnf.12 review of the dark pigment
 * vector. Real resolver output through the real vector; nothing is mocked.
 */
import { describe, it, expect } from '@jest/globals';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { resolvePigmentVector } from '../services/appearancePigmentVector.mjs';
import * as vectorModule from '../services/appearancePigmentVector.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';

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
const scores = {
  pheomelaninDepth: 500,
  pheomelaninHue: 500,
  pigmentSaturation: 500,
  eumelaninDepth: 500,
  maneTailContrast: 500,
};

function resolved(overrides) {
  const genotype = { ...base, ...overrides };
  const result = resolveAppearanceGenome(buildAppearanceGenomeRecord(genotype, 'Mare'), {
    colorGenotype: genotype,
    sex: 'Mare',
  });
  expect(result.status).toBe('resolved');
  return result;
}
const interpretationOf = overrides => resolved(overrides).interpretation;
const vectorOf = overrides => resolvePigmentVector(interpretationOf(overrides), { scores, bayBlackDistribution: 500 });

describe('F1: silver never lightens the legs more than the body', () => {
  // Silver acts on eumelanin (black) hair and is strongest on mane and tail;
  // the black lower legs are diluted only to a dark grey. Brunberg et al. 2006,
  // BMC Genetics 7:46 (PMEL17, silver); UC Davis VGL silver test summary.
  for (const [label, overrides] of [
    ['silver black', { ...black, Z_Silver: 'Z/n' }],
    ['silver bay', { Z_Silver: 'Z/n' }],
    ['double silver black', { ...black, Z_Silver: 'Z/Z' }],
  ]) {
    it(`${label}: legs are at least as dark as the body and lighter than not silver`, () => {
      const vector = vectorOf(overrides);
      const plain = vectorOf({ ...overrides, Z_Silver: 'n/n' });
      const hair = vector.birth.blackHair;
      expect(hair.legIntensity).toBeGreaterThanOrEqual(hair.bodyIntensity);
      expect(hair.legIntensity).toBeLessThan(plain.birth.blackHair.legIntensity);
      expect(hair.pointIntensity).toBeLessThan(hair.bodyIntensity);
    });
  }

  it('without silver, legs share the points factor of every other dilution (no change)', () => {
    const vector = vectorOf({ Cr_Cream: 'Cr/Cr' });
    expect(vector.birth.blackHair.legIntensity).toBe(vector.birth.blackHair.pointIntensity);
    expect(vector.birth.redHair.legIntensity).toBe(vector.birth.redHair.pointIntensity);
  });

  it('silver on a chestnut is cryptic and touches nothing', () => {
    const vector = vectorOf({ ...chestnut, Z_Silver: 'Z/n' });
    expect(vector.crypticDilutions).toContain('silver');
    expect(vector.birth.redHair.legIntensity).toBe(1);
  });
});

describe('F2: a rejected vector is handled explicitly by naming', () => {
  it('naming reports a rejected vector as a rejection, never a thrown TypeError', () => {
    const { record } = resolved({});
    const result = resolveMolecularPhenotypeName(record, { colorGenotype: base, sex: 'Mare' }, null, {
      pigmentVectorResolver: () => ({ status: 'rejected', reason: 'vectorFailed' }),
    });
    expect(result.status).toBe('rejected');
    expect(result.reason).toBe('pigmentVectorRejected');
    expect(JSON.stringify(result.problems)).not.toMatch(/TypeError|Cannot read/);
  });
});

describe('F4: compound paths through the vector', () => {
  it('snowdrop and sunshine on opposite copies (trans) apply the compound, flagged research-only', () => {
    const interpretation = interpretationOf(chestnut);
    interpretation.limitedCalls.snowdrop = { copies: 1, expression: 'expressed', compoundWithSunshine: 'trans' };
    interpretation.limitedCalls.sunshine = { copies: 1, expression: 'expressed', compoundWithSnowdrop: 'trans' };
    const vector = resolvePigmentVector(interpretation, { scores });
    const plain = vectorOf(chestnut);
    expect(vector.expressedDilutions).toContain('snowdropSunshine');
    expect(vector.birth.redHair.bodyIntensity).toBeCloseTo(0.2, 6);
    expect(vector.birth.redHair.bodyIntensity).toBeLessThan(plain.birth.redHair.bodyIntensity);
    expect(vector.birth.iris.pigmentation).toBeLessThan(1);
    expect(vector.phaseDependentDilutions).toEqual([]);
    expect(vector.transforms.every(entry => entry.researchOnly)).toBe(true);
    expect(vector.dilutionClassResearchOnly).toBe(true);
  });

  it('cream and pearl on the same copy (cis) leave a single cream and carry pearl', () => {
    const interpretation = interpretationOf({ ...chestnut, Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' });
    interpretation.dilutions.pearl = { copies: 1, expression: 'carrier', compoundWithCream: 'cis' };
    const vector = resolvePigmentVector(interpretation, { scores });
    const single = vectorOf({ ...chestnut, Cr_Cream: 'Cr/n' });
    expect(vector.birth).toEqual(single.birth);
    expect(vector.expressedDilutions).toEqual(['cream']);
    expect(vector.carriedDilutions).toContain('pearl');
    expect(vector.phaseDependentDilutions).toEqual([]);
  });

  it('the research-only flag reaches the dilution class for sunshine, and only for it', () => {
    const sunshine = vectorOf({ ...chestnut, Sun_Sunshine: 'sun/sun' });
    expect(sunshine.dilutionClass).toBe('red+sunshine');
    expect(sunshine.dilutionClassResearchOnly).toBe(true);
    expect(sunshine.researchOnlyDilutions).toEqual(['sunshine']);
    const snowdrop = vectorOf({ ...chestnut, Sdp_Snowdrop: 'sdp/sdp' });
    expect(snowdrop.dilutionClassResearchOnly).toBe(false);
    expect(snowdrop.researchOnlyDilutions).toEqual([]);
    expect(vectorOf({ Cr_Cream: 'Cr/n' }).dilutionClassResearchOnly).toBe(false);
  });
});

describe('F3: brindle is an overlay', () => {
  it('brindle is reported and never changes the birth vector', () => {
    const plain = vectorOf({ Cr_Cream: 'Cr/n' });
    const interpretation = interpretationOf({ Cr_Cream: 'Cr/n' });
    interpretation.patterns.brindle = { present: true };
    const brindle = resolvePigmentVector(interpretation, { scores, bayBlackDistribution: 500 });
    expect(brindle.overlays).toEqual(['brindle']);
    expect(brindle.birth).toEqual(plain.birth);
  });
});

it('the module exports no new player-facing surface', () => {
  expect(Object.keys(vectorModule).sort()).toEqual(
    ['pigmentVectorChannels', 'pigmentVectorVersion', 'resolvePigmentVector'].sort(),
  );
});

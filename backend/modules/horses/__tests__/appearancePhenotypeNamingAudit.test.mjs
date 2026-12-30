/**
 * appearancePhenotypeNamingAudit.test.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): full equivalence audit of dark molecular
 * phenotype naming against live `coatColorNaming.test.mjs` / `calculatePhenotype`,
 * verifying 0 unexpected mismatches across all owner coat names, family shades,
 * and pattern overlays, plus counterfactual biological-gap & review-invariant checks.
 * Pure; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { appearanceTendencyRecordVersion } from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import {
  buildBayAppearanceProfile,
  evaluateQuantitativeModifiers,
  molecularPhenotypeNamingVersion,
  resolveMolecularPhenotypeName,
} from '../services/appearancePhenotypeNaming.mjs';
import * as namingAudit from '../services/appearancePhenotypeNamingAudit.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { thirteenNames, namesByLpCopies, spellings, copiesIn } from './leopardSpellings.mjs';

const { auditMolecularPhenotypeNaming, compareNames } = namingAudit;

function tendencyRecord(values) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values: {
      bayBlackDistribution: 500,
      sooty: 200,
      pangare: 200,
      flaxen: 200,
      ...values,
    },
    provenance: { kind: 'breedSeed' },
    problems: [],
  };
}

function molecularRecordFor(colorGenotype, sex = 'Mare') {
  return {
    storedGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
    source: { colorGenotype, sex },
  };
}

const wildType = {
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

describe('Q624 restricted points on a bay founder', () => {
  const bay = { E_Extension: 'E/e', A_Agouti: 'A/a' };

  function compare(options, colorGenotype = bay, storedTendencies = tendencyRecord({ bayBlackDistribution: 200 })) {
    return auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(colorGenotype, 'Mare'),
      colorGenotype,
      storedTendencies,
      ...options,
    });
  }

  it.each([
    [{}, 'Standard Bay'],
    [{ family: 'Bay', explicitShade: 'standard' }, 'Standard Bay'],
    [{ family: 'Bay', explicitShade: 'blood' }, 'Blood Bay'],
  ])('explains only the point distribution difference for %j', (options, liveName) => {
    const storedTendencies = tendencyRecord({ bayBlackDistribution: 200 });
    expect(compare(options, bay, storedTendencies)).toEqual({
      outcome: 'expectedMolecularGap',
      reason: 'restrictedPointsOnBayFounder',
      liveName,
      molecularName: 'Wild Bay',
    });
    expect(storedTendencies.values.bayBlackDistribution).toBe(200);
  });

  it('does not treat the live Extension default as evidence of an eligible founder', () => {
    expect(compare({}, { A_Agouti: 'A/a' })).toEqual({
      outcome: 'unexpectedMismatch',
      reason: 'nameDiverged',
      liveName: 'Standard Bay',
      molecularName: 'Wild Bay',
    });
  });

  it.each(['E/E', 'e/E'])('recognizes the other eligible Extension pair %s', extension => {
    expect(compare({}, { ...bay, E_Extension: extension })).toEqual({
      outcome: 'expectedMolecularGap',
      reason: 'restrictedPointsOnBayFounder',
      liveName: 'Standard Bay',
      molecularName: 'Wild Bay',
    });
  });

  it('keeps the opposite shade-only gap distinct and genuine Wild Bay agreement intact', () => {
    const wild = { family: 'Bay', explicitShade: 'wild' };
    expect(compare(wild, bay, tendencyRecord({ bayBlackDistribution: 350 }))).toEqual({
      outcome: 'expectedMolecularGap',
      reason: 'wildBayRequiresRestrictedPoints',
      liveName: 'Wild Bay',
      molecularName: 'Standard Bay',
    });
    expect(compare(wild, bay, tendencyRecord({ bayBlackDistribution: 349 }))).toEqual({
      outcome: 'match',
      reason: null,
      liveName: 'Wild Bay',
      molecularName: 'Wild Bay',
    });
  });

  it('keeps a shade divergence hidden by restricted points visible to the audit', () => {
    // Without a family the live engine picks Standard Bay. With ordinary points
    // the replacement would honor the explicit shade and return Blood Bay.
    expect(compare({ explicitShade: 'blood' })).toEqual({
      outcome: 'unexpectedMismatch',
      reason: 'nameDiverged',
      liveName: 'Standard Bay',
      molecularName: 'Wild Bay',
    });
  });

  it.each([
    [{ MFSD12_Mushroom: 'M/N' }, 'Mushroom Bay', 'Wild Bay'],
    [{ Cr_Cream: 'Cr/n' }, 'Classic Buckskin', 'Wild Buckskin'],
    [{ A_Agouti: 'At/a' }, 'Standard Seal Brown', 'Wild Bay'],
  ])('does not excuse a different coat for %j', (extra, liveName, molecularName) => {
    expect(compare({}, { ...bay, ...extra })).toEqual({
      outcome: 'unexpectedMismatch',
      reason: 'nameDiverged',
      liveName,
      molecularName,
    });
  });

  it.each(['inherited', 'legacySeed'])('does not excuse %s records as founders', kind => {
    const stored = tendencyRecord({ bayBlackDistribution: 200 });
    stored.provenance.kind = kind;
    expect(compare({}, bay, stored).outcome).toBe('unexpectedMismatch');
  });

  it.each([
    { family: 'Chestnut', explicitShade: 'standard' },
    { family: 'Bay', explicitShade: 'unknown' },
  ])('does not treat a fallback for %j as verified Bay shade agreement', options => {
    expect(compare(options).outcome).toBe('unexpectedMismatch');
  });

  it('leaves unresolved channels incomparable even on a restricted-point founder', () => {
    const result = compare({}, { ...bay, Cr_Cream: 'INVALID' });
    expect(result.outcome).toBe('notComparable');
    expect(result.unresolvedChannels).toContain('cream');
  });
});

describe('Equivalence audit against live coatColorNaming.test.mjs (0 unexpected mismatches)', () => {
  const bases = {
    chestnut: { E_Extension: 'e/e', A_Agouti: 'A/a' },
    bay: { E_Extension: 'E/e', A_Agouti: 'A/a' },
    wild: { E_Extension: 'E/e', A_Agouti: 'A+/a' },
    seal: { E_Extension: 'E/e', A_Agouti: 'At/a' },
    black: { E_Extension: 'E/e', A_Agouti: 'a/a' },
  };
  const mods = {
    cr1: { Cr_Cream: 'Cr/n' },
    cr2: { Cr_Cream: 'Cr/Cr' },
    prl1: { Prl_Pearl: 'prl/n' },
    prl2: { Prl_Pearl: 'prl/prl' },
    dun: { D_Dun: 'D/nd2' },
    z: { Z_Silver: 'Z/n' },
    ch: { Ch_Champagne: 'Ch/n' },
    mHom: { MFSD12_Mushroom: 'M/M' },
    mHet: { MFSD12_Mushroom: 'M/N' },
    rn: { Rn_Roan: 'Rn/rn' },
    sdp1: { Sdp_Snowdrop: 'sdp/n' },
    sdp2: { Sdp_Snowdrop: 'sdp/sdp' },
    sun1: { Sun_Sunshine: 'sun/n' },
    sun2: { Sun_Sunshine: 'sun/sun' },
  };

  function genes(spec) {
    const [base, ...rest] = spec.split(' ');
    return Object.assign({ ...wildType, ...bases[base] }, ...rest.map(mod => mods[mod]));
  }

  const paritySpecs = [
    'bay ch',
    'bay ch dun',
    'bay ch prl2',
    'bay ch cr1',
    'bay ch cr1 prl1',
    'bay dun',
    'bay dun rn',
    'bay prl2',
    'bay prl2 dun',
    'bay rn',
    'black prl2',
    'black prl2 dun',
    'black prl2 rn',
    'black rn',
    'bay cr1 prl1',
    'bay cr1 rn',
    'chestnut prl2',
    'chestnut prl2 dun',
    'chestnut prl2 rn',
    'black ch',
    'black ch dun',
    'black ch prl2',
    'black ch rn',
    'black ch cr1',
    'black ch cr1 prl1',
    'chestnut cr2',
    'chestnut cr2 dun',
    'chestnut cr2 prl1',
    'bay cr1 dun',
    'chestnut cr1 dun',
    'chestnut ch',
    'chestnut ch dun',
    'chestnut ch prl2',
    'chestnut ch cr1',
    'chestnut ch cr1 prl1',
    'black dun',
    'black dun rn',
    'bay mHom ch',
    'bay mHom',
    'bay mHom dun',
    'bay mHom prl2',
    'bay mHom rn',
    'black mHom',
    'bay mHom cr1',
    'chestnut mHom',
    'chestnut mHom prl2',
    'chestnut mHom cr2 prl1',
    'chestnut mHom ch',
    'chestnut mHom cr1',
    'chestnut mHom cr1 prl1',
    'bay mHom cr2 prl1',
    'chestnut mHom dun',
    'chestnut mHom rn',
    'seal mHom',
    'black mHom cr1',
    'chestnut cr1 prl1',
    'chestnut cr1 rn',
    'bay cr2',
    'bay cr2 dun',
    'bay cr2 prl1',
    'bay cr2 rn',
    'chestnut dun',
    'chestnut dun rn',
    'chestnut rn',
    'seal ch',
    'seal ch dun',
    'seal ch prl2',
    'seal ch cr1',
    'seal ch cr1 prl1',
    'seal cr1',
    'seal dun',
    'seal prl2',
    'seal prl2 dun',
    'seal cr2',
    'seal cr2 prl1',
    'bay z ch',
    'bay z',
    'bay z dun',
    'bay z prl2',
    'bay z rn',
    'black z',
    'black z prl2',
    'black z rn',
    'bay z cr1',
    'black z ch',
    'bay z cr1 dun',
    'black z dun',
    'bay z cr2',
    'seal z ch',
    'seal z',
    'black z cr1',
    'black z cr2',
    'black cr1',
    'black cr1 prl1',
    'black cr2',
    'black cr2 dun',
    'black cr2 prl1',
    'black cr1 dun',
    'wild ch',
    'wild ch prl2',
    'wild ch cr1',
    'wild ch cr1 prl1',
    'wild',
    'wild prl2',
    'wild cr1',
    'wild cr1 prl1',
    'wild cr2',
    'wild cr2 prl1',
    'bay sdp2',
    'bay sun2',
    'bay sdp1 sun1',
    'chestnut sdp2',
    'chestnut sun2',
    'chestnut sdp1 sun1',
    'black sdp2',
    'black sun2',
    'black sdp1 sun1',
    'seal sdp2',
    'seal sun2',
    'seal sdp1 sun1',
    'wild sdp2',
    'wild sun2',
    'wild sdp1 sun1',
    'bay cr1 sdp2',
    'bay cr1 sun2',
    'chestnut cr1 sdp2',
    'chestnut cr1 sun2',
    'seal cr1 sdp2',
    'seal cr1 sun2',
    'wild cr1 sdp2',
    'wild cr1 sun2',
    'bay prl2 sdp2',
    'bay prl2 sun2',
    'black prl2 sdp2',
    'black prl2 sun2',
    'chestnut prl2 sdp2',
    'chestnut prl2 sun2',
    'seal prl2 sdp2',
    'seal prl2 sun2',
    'wild prl2 sdp2',
    'wild prl2 sun2',
    'black cr1 sdp2',
    'black cr1 sun2',
  ];

  const familyShades = [
    ['bay', 'Bay', 'standard'],
    ['bay', 'Bay', 'dark'],
    ['bay', 'Bay', 'light'],
    ['bay', 'Bay', 'blood'],
    ['bay', 'Bay', 'copper'],
    ['bay', 'Bay', 'honey'],
    ['chestnut', 'Chestnut', 'standard'],
    ['chestnut', 'Chestnut', 'medium'],
    ['chestnut', 'Chestnut', 'dark'],
    ['chestnut', 'Chestnut', 'light'],
    ['chestnut', 'Chestnut', 'golden'],
    ['black', 'Black', 'standard'],
    ['black', 'Black', 'faded'],
    ['chestnut cr1', 'Palomino', 'standard'],
    ['chestnut cr1', 'Palomino', 'golden'],
    ['chestnut cr1', 'Palomino', 'pale'],
    ['chestnut cr1', 'Palomino', 'copper'],
    ['chestnut cr1', 'Palomino', 'chocolate'],
    ['chestnut cr1', 'Palomino', 'light'],
    ['chestnut cr1', 'Palomino', 'classic'],
    ['chestnut cr1', 'Palomino', 'dark'],
    ['chestnut cr1', 'Palomino', 'isabella'],
    ['bay cr1', 'Buckskin', 'standard'],
    ['bay cr1', 'Buckskin', 'burnished'],
    ['bay cr1', 'Buckskin', 'golden'],
    ['bay cr1', 'Buckskin', 'cream'],
    ['bay cr1', 'Buckskin', 'copper'],
    ['seal', 'Seal Brown', 'standard'],
    ['seal', 'Seal Brown', 'dark'],
    ['seal', 'Seal Brown', 'light'],
  ];

  it('achieves 100% match across all 148+ owner coat names, family shades, and pattern overlays', () => {
    expect(molecularPhenotypeNamingVersion).toBe(1);
    const unexpected = [];
    for (const spec of paritySpecs) {
      const colorGenotype = genes(spec);
      const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
      const result = auditMolecularPhenotypeNaming({ storedGenome, colorGenotype });
      if (result.outcome !== 'match') {
        unexpected.push({ spec, ...result });
      }
    }
    for (const [spec, family, explicitShade] of familyShades) {
      const colorGenotype = genes(spec);
      const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
      const result = auditMolecularPhenotypeNaming({
        storedGenome,
        colorGenotype,
        family,
        explicitShade,
      });
      if (result.outcome !== 'match') {
        unexpected.push({ spec, family, explicitShade, ...result });
      }
    }
    for (const extra of [
      { W_DominantWhite: 'W3/w' },
      { W_DominantWhite: 'W17/w' },
      { W_DominantWhite: 'W5/w' },
      { W_DominantWhite: 'W20/W20' },
      { W_DominantWhite: 'W5/W20' },
      { G_Gray: 'G/g' },
      { LP_LeopardComplex: 'LP/lp' },
      { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' },
      { BR1_Brindle1: 'BR1/n' },
    ]) {
      const colorGenotype = { ...wildType, ...extra };
      const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
      const result = auditMolecularPhenotypeNaming({ storedGenome, colorGenotype });
      if (result.outcome !== 'match') {
        unexpected.push({ extra, ...result });
      }
    }
    const sealGenotype = genes('seal');
    const sealAudit = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(sealGenotype, 'Mare'),
      colorGenotype: sealGenotype,
      storedTendencies: tendencyRecord({ bayBlackDistribution: 900 }),
      family: 'Seal Brown',
      explicitShade: 'dark',
    });
    // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise changing this file).
    // Old contract: near-body-wide black was Sealskin whatever the shade, and Sealskin elsewhere was a documented gap.
    // New contract: Sealskin is gone, so near-body-wide black gets the asked Seal Brown shade and that gap is removed.
    expect(sealAudit).toMatchObject({
      outcome: 'match',
      liveName: 'Dark Seal Brown',
      molecularName: 'Dark Seal Brown',
    });
    expect(unexpected).toEqual([]);
  });

  it('classifies documented biological gaps accurately and never masks unrelated bugs or unresolved channels', () => {
    const colorGenotype = genes('chestnut mHet');
    const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
    const audit = auditMolecularPhenotypeNaming({ storedGenome, colorGenotype });
    expect(audit.outcome).toBe('expectedMolecularGap');
    expect(audit.reason).toBe('mushroomHeterozygousRecessive');
    expect(audit.liveName).toBe('Mushroom Chestnut');
    expect(audit.molecularName).toBe('Standard Chestnut');

    const crPrlGenotype = { ...wildType, Prl_Pearl: 'cr/prl' };
    const crPrlAudit = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(crPrlGenotype, 'Mare'),
      colorGenotype: crPrlGenotype,
    });
    expect(crPrlAudit.outcome).toBe('expectedMolecularGap');
    expect(crPrlAudit.reason).toBe('pearlSlotCreamUnreadByLiveEngine');

    const bayWildAudit = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(genes('bay'), 'Mare'),
      colorGenotype: genes('bay'),
      family: 'Bay',
      explicitShade: 'wild',
    });
    expect(bayWildAudit.outcome).toBe('expectedMolecularGap');
    expect(bayWildAudit.reason).toBe('wildBayRequiresRestrictedPoints');

    const badEdxw = { ...wildType, E_Extension: 'e/e', EDXW: 'INVALID' };
    const badEdxwAudit = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(badEdxw, 'Mare'),
      colorGenotype: badEdxw,
    });
    expect(badEdxwAudit.outcome).toBe('notComparable');
    expect(badEdxwAudit.unresolvedChannels).toContain('edenWhite');

    // Counterfactual guards prevent Bay/wild from masking M/N mismatches.
    const bayMHet = genes('bay mHet');
    const bayMHetWild = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(bayMHet, 'Mare'),
      colorGenotype: bayMHet,
      family: 'Bay',
      explicitShade: 'wild',
    });
    expect(bayMHetWild.reason).not.toBe('wildBayRequiresRestrictedPoints');
  });

  it('enforces Round 1 review invariants (unresolved channels, Seal Brown agreement, explicitShade guards, modifier hygiene)', () => {
    const badCream = { ...wildType, Cr_Cream: 'INVALID' };
    const badCreamRes = resolveMolecularPhenotypeName(buildAppearanceGenomeRecord(badCream, 'Mare'), {
      colorGenotype: badCream,
      sex: 'Mare',
    });
    expect(badCreamRes.status).toBe('resolved');
    expect(badCreamRes.phenotype.namingConfidence).toBe('partial');
    expect(badCreamRes.phenotype.hasUnresolvedChannels).toBe(true);
    expect(badCreamRes.phenotype.unresolvedChannels).toContain('cream');

    const bay = molecularRecordFor({ ...wildType });
    for (const depth of [150, 375, 500, 750, 880]) {
      const res = resolveMolecularPhenotypeName(
        bay.storedGenome,
        bay.source,
        tendencyRecord({ bayBlackDistribution: 750 }),
        { shadeAxes: { pheomelaninDepth: depth, saturation: 500, eumelaninDepth: 750 } },
      );
      expect(res.phenotype.baseColorName).toBe(res.phenotype.bayAppearanceProfile.compositeName);
    }

    const wildReject = resolveMolecularPhenotypeName(
      bay.storedGenome,
      bay.source,
      tendencyRecord({ bayBlackDistribution: 500 }),
      { explicitShade: 'wild' },
    );
    expect(wildReject.phenotype.baseColorName).toBe('Standard Bay');
    expect(wildReject.phenotype.continuousShadeKey).toBe('standard');

    const badShade = resolveMolecularPhenotypeName(
      bay.storedGenome,
      bay.source,
      tendencyRecord({ bayBlackDistribution: 500 }),
      { explicitShade: '__proto__' },
    );
    expect(badShade.phenotype.baseColorName).toBe('Standard Bay');
    expect(badShade.phenotype.continuousShadeKey).toBe('standard');

    // nearBodyWide names the asked Seal Brown shade; an unknown or prototype explicitShade reads as standard.
    for (const [shade, name, key] of [
      ['light', 'Light Seal Brown', 'light'],
      ['dark', 'Dark Seal Brown', 'dark'],
      ['__proto__', 'Standard Seal Brown', 'standard'],
      ['unknownShade', 'Standard Seal Brown', 'standard'],
    ]) {
      const nbwRes = resolveMolecularPhenotypeName(
        bay.storedGenome,
        bay.source,
        tendencyRecord({ bayBlackDistribution: 900 }),
        { explicitShade: shade },
      );
      expect(nbwRes.phenotype.baseColorName).toBe(name);
      expect(nbwRes.phenotype.continuousShadeKey).toBe(key);
      expect(nbwRes.phenotype.bayAppearanceProfile.compositeName).toBe('Standard Seal Brown');
    }

    const wildBayRes = resolveMolecularPhenotypeName(
      bay.storedGenome,
      bay.source,
      tendencyRecord({ bayBlackDistribution: 200 }),
    );
    expect(wildBayRes.phenotype.continuousShadeKey).toBe('wild');

    const chest = molecularRecordFor({ ...wildType, E_Extension: 'e/e' });
    const chestRes = resolveMolecularPhenotypeName(chest.storedGenome, chest.source);
    expect(chestRes.phenotype.bayAppearanceProfile).toBeNull();
    expect(chestRes.phenotype.bayDistributionSource).toBeNull();

    const noSunFade = buildBayAppearanceProfile({
      bayBlackDistribution: 500,
      bodyToneScore: 500,
      eumelaninDepth: 100,
      sunFaded: false,
    });
    expect(noSunFade.blackQuality).toBe('faded');
    expect(noSunFade.modifiers).not.toContain('sunFaded');

    const nanMod = evaluateQuantitativeModifiers({
      tendencies: { sooty: Number.NaN },
      threshold: 0,
      baseFamily: 'bay',
    });
    expect(nanMod.labels).toEqual([]);
    expect(nanMod.scores).toEqual({ sooty: null, flaxen: null, pangare: null });

    const nullBase = evaluateQuantitativeModifiers({
      tendencies: { sooty: 900, flaxen: 900, pangare: 900 },
      baseFamily: null,
    });
    expect(nullBase.labels).toEqual([]);

    const palominoFlaxen = evaluateQuantitativeModifiers({
      tendencies: { sooty: 200, flaxen: 950, pangare: 200 },
      baseFamily: 'red',
      creamCopies: 1,
    });
    expect(palominoFlaxen.isFlaxen).toBe(false);

    const pseudoDoubleCream = evaluateQuantitativeModifiers({
      tendencies: { sooty: 950, flaxen: 950, pangare: 950 },
      baseFamily: 'red',
      creamCopies: 1,
      pearlExpressed: true,
    });
    expect(pseudoDoubleCream.labels).toEqual([]);

    const brindleRec = molecularRecordFor({ ...wildType, BR1_Brindle1: 'BR1/n' });
    const brindleRes = resolveMolecularPhenotypeName(
      brindleRec.storedGenome,
      brindleRec.source,
      tendencyRecord({ sooty: 950, pangare: 950 }),
    );
    expect(brindleRes.phenotype.displayColorName).toBe('Brindle');
    expect(brindleRes.phenotype.modifiers.labels).toEqual([]);

    const appRec = molecularRecordFor({ ...wildType, LP_LeopardComplex: 'LP/lp' });
    const appRes = resolveMolecularPhenotypeName(
      appRec.storedGenome,
      appRec.source,
      tendencyRecord({ sooty: 950, pangare: 950 }),
    );
    expect(appRes.phenotype.displayColorName).toBe(appRes.phenotype.baseColorName);
    expect(appRes.phenotype.modifiers.labels).toEqual([]);
  });
});

describe('a leopard name must fit its own genes (Equoria-yew2m, V4)', () => {
  /** What the audit compares for one horse, with the two names replaced by those of a faulty engine. */
  function compareFaulty(genes, liveName, molecularName) {
    const colorGenotype = { ...wildType, ...genes };
    const { storedGenome, source } = molecularRecordFor(colorGenotype);
    const molecular = resolveMolecularPhenotypeName(storedGenome, source).phenotype;
    return compareNames({
      colorGenotype,
      live: { ...calculatePhenotype(colorGenotype), colorName: liveName },
      molecular: { ...molecular, baseColorName: molecularName },
    });
  }
  const misfit = { outcome: 'unexpectedMismatch', reason: 'leopardNameDoesNotFit' };
  const oneCopy = { LP_LeopardComplex: 'LP/lp' };
  const twoCopies = { LP_LeopardComplex: 'LP/LP' };
  const pattern1 = { PATN1_Pattern1: 'PATN1/patn1' };

  it.each([
    ['Snowcap from both for one copy', oneCopy, 'Snowcap', 'Snowcap'],
    ['Leopard from both for two copies', twoCopies, 'Leopard', 'Leopard'],
    ['the same with PATN1', { ...twoCopies, ...pattern1 }, 'Leopard', 'Leopard'],
    ['a leopard name from both without LP', {}, 'Varnish Roan', 'Varnish Roan'],
    ['two names of the old list without PATN1', oneCopy, 'Snowcap', 'Fewspot Leopard'],
    ['two names of the old list with PATN1', { ...twoCopies, ...pattern1 }, 'Blanket', 'Leopard'],
    ['one misfit in the live name', oneCopy, 'Snowcap', 'Varnish Roan'],
    ['one misfit in the hidden name', oneCopy, 'Varnish Roan', 'Snowcap'],
  ])('rejects %s', (_label, genes, liveName, molecularName) => {
    expect(compareFaulty(genes, liveName, molecularName)).toEqual(misfit);
  });

  it('accepts every fitting name and still sees two different coats', () => {
    for (const [lp, pattern] of spellings(copies => copies > 0)) {
      const genes = { LP_LeopardComplex: lp, PATN1_Pattern1: pattern };
      for (const name of thirteenNames) {
        const fits = namesByLpCopies[copiesIn(lp)].includes(name);
        expect([lp, name, compareFaulty(genes, name, name)]).toEqual([
          lp,
          name,
          fits ? { outcome: 'match', reason: null } : misfit,
        ]);
      }
      expect(compareFaulty(genes, 'Varnish Roan', 'Varnish Roan').outcome).toBe('match');
    }
    expect(compareFaulty({}, 'Standard Bay', 'Standard Chestnut')).toBeNull();
  });

  it('finds no misfit in any spelling, over the names the engines give now', () => {
    for (const [lp, pattern] of spellings(() => true)) {
      for (const E_Extension of ['E/E', 'E/e', 'e/e']) {
        for (const A_Agouti of ['A/A', 'A/a', 'a/a']) {
          const colorGenotype = { ...wildType, E_Extension, A_Agouti, LP_LeopardComplex: lp, PATN1_Pattern1: pattern };
          const result = auditMolecularPhenotypeNaming({
            storedGenome: buildAppearanceGenomeRecord(colorGenotype, 'Mare'),
            colorGenotype,
          });
          expect([lp, pattern, result.outcome]).toEqual([lp, pattern, 'match']);
          if (copiesIn(lp) > 0) {
            expect(namesByLpCopies[copiesIn(lp)]).toContain(result.liveName);
          }
        }
      }
    }
  });
});

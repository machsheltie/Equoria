/**
 * Genetics slice 3 (Equoria-8xxnf): the dark equivalence harness between the
 * live colour engine and the molecular resolver. Biology only (owner q413).
 * Zero unexpected mismatches over every genotype the game generates or breeds
 * for every breed, every legacy allele pair the game can hold, targeted
 * multi-locus horses and a seeded fuzz; the named legacy gaps
 * (edxwActsAsExtension, pearlSlotCreamUnreadByLiveEngine,
 * mushroomExpressedFromOneCopy, mushroomShownOnNonRedBase) fire only where
 * they predict; and the harness does catch a real disagreement. Pure; no
 * database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { buildAppearanceGenomeRecord, legacyGenotypeFingerprint } from '../services/appearanceGenomeRecord.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { canonicalAllelePair, isLethalCombination } from '../services/allelePairRules.mjs';
import {
  compareAppearanceEquivalence,
  comparedChannels,
  expectedLegacyGaps,
  projectLegacyBiology,
} from '../services/appearanceLegacyEquivalence.mjs';
import { dilutedColorName } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const breedProfiles = readdirSync(breedsDir).map(file => {
  const body = readFileSync(join(breedsDir, file), 'utf8');
  return [file, JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1])];
});

const whiteNumbers = [3, 4, 5, 10, 13, 15, 17, 19, 20, 22, 30, 31, 32, 35, 37];
const splashNumbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Every allele each legacy locus can hold, in the spellings the live engine writes. */
const legacyTokens = {
  E_Extension: ['E', 'e'],
  A_Agouti: ['A+', 'A', 'At', 'a'],
  Cr_Cream: ['Cr', 'n'],
  Prl_Pearl: ['prl', 'cr', 'n'],
  Sdp_Snowdrop: ['sdp', 'n'],
  Sun_Sunshine: ['sun', 'n'],
  D_Dun: ['D', 'nd1', 'nd2'],
  Z_Silver: ['Z', 'n'],
  Ch_Champagne: ['Ch', 'n'],
  G_Gray: ['G', 'g'],
  Rn_Roan: ['Rn', 'rn'],
  W_DominantWhite: ['W', ...whiteNumbers.map(n => `W${n}`), 'w'],
  TO_Tobiano: ['TO', 'to'],
  O_FrameOvero: ['O', 'n'],
  SB1_Sabino1: ['SB1', 'n'],
  SW_SplashWhite: ['SW', ...splashNumbers.map(n => `SW${n}`), 'n'],
  LP_LeopardComplex: ['LP', 'lp'],
  PATN1_Pattern1: ['PATN1', 'patn1'],
  EDXW: ['EDXW1', 'EDXW2', 'EDXW3', 'n'],
  MFSD12_Mushroom: ['M', 'N'],
  BR1_Brindle1: ['br1', 'n'],
};

/** Every non-lethal pair per locus, spelled the canonical way inheritance writes it. */
const allowedPairs = Object.fromEntries(
  Object.entries(legacyTokens).map(([locus, tokens]) => {
    const pairs = new Set();
    tokens.forEach((a, i) =>
      tokens.slice(i).forEach(b => {
        const pair = canonicalAllelePair(locus, `${a}/${b}`);
        if (!isLethalCombination(locus, pair)) {
          pairs.add(pair);
        }
      }),
    );
    return [locus, [...pairs]];
  }),
);

function compare(colorGenotype, sex = 'Mare') {
  return compareAppearanceEquivalence({
    colorGenotype,
    sex,
    appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
  });
}

function channel(result, name) {
  return result.channels.find(c => c.channel === name);
}

/** Every finding that is not allowed: a rejection, or an unexpected mismatch. */
function problems(cases) {
  const found = [];
  for (const { colorGenotype, sex } of cases) {
    const result = compare(colorGenotype, sex);
    if (result.status !== 'compared') {
      found.push({ colorGenotype, sex, rejected: result.reason });
      continue;
    }
    for (const c of result.channels.filter(x => x.outcome === 'unexpectedMismatch')) {
      found.push({ colorGenotype, sex, channel: c.channel, legacy: c.legacy, molecular: c.molecular });
    }
  }
  return found;
}

describe('zero unexpected mismatches', () => {
  it('over every genotype generated for every breed profile, and the profile-less starter', () => {
    const rng = seededRng(4131);
    const cases = [];
    for (const [, profile] of [...breedProfiles, ['none', null]]) {
      for (let i = 0; i < 6; i++) {
        cases.push({ colorGenotype: generateGenotype(profile, rng), sex: i % 2 ? 'Mare' : 'Stallion' });
      }
    }
    expect(cases.length).toBeGreaterThan(1800);
    expect(problems(cases)).toEqual([]);
  });

  it('over every foal bred from two generated parents of each breed (foaling path)', () => {
    const rng = seededRng(4132);
    const cases = breedProfiles.map(([, profile], i) => ({
      colorGenotype: inheritColorGenotype(generateGenotype(profile, rng), generateGenotype(profile, rng), profile, rng),
      sex: i % 2 ? 'Filly' : 'Colt',
    }));
    expect(problems(cases)).toEqual([]);
  });

  it('over every allowed legacy pair of every locus, on red, bay and black, for both sexes', () => {
    const backgrounds = [
      { E_Extension: 'e/e', A_Agouti: 'A/a' },
      { E_Extension: 'E/e', A_Agouti: 'A/a' },
      { E_Extension: 'E/E', A_Agouti: 'a/a' },
    ];
    const cases = [];
    for (const [locus, pairs] of Object.entries(allowedPairs)) {
      for (const pair of pairs) {
        for (const background of backgrounds) {
          for (const sex of ['Mare', 'Stallion']) {
            cases.push({ colorGenotype: { ...background, [locus]: pair }, sex });
          }
        }
      }
    }
    expect(allowedPairs.EDXW).toEqual(expect.arrayContaining(['EDXW1/EDXW1', 'EDXW1/EDXW3', 'EDXW3/EDXW3']));
    expect(allowedPairs.EDXW).not.toContain('EDXW2/EDXW2');
    expect(problems(cases)).toEqual([]);
  });

  it('over a seeded fuzz of whole legacy genotypes, loci sometimes left out', () => {
    const rng = seededRng(4133);
    const pick = list => list[Math.floor(rng() * list.length)];
    const cases = Array.from({ length: 4000 }, () => {
      const colorGenotype = {};
      for (const [locus, pairs] of Object.entries(allowedPairs)) {
        if (rng() >= 0.1) {
          colorGenotype[locus] = pick(pairs);
        }
      }
      return { colorGenotype, sex: pick(['Mare', 'Stallion', 'Gelding', null]) };
    });
    expect(problems(cases)).toEqual([]);
  });
});

describe('targeted multi-locus horses', () => {
  it.each([
    [
      'wild bay and seal brown are the bay family (q417)',
      { E_Extension: 'E/e', A_Agouti: 'A+/At' },
      'basePigmentFamily',
    ],
    ['nd1/nd2 is not dun (q395)', { D_Dun: 'nd1/nd2' }, 'trueDunPresent'],
    ['silver on a chestnut is cryptic on both sides', { E_Extension: 'e/e', Z_Silver: 'Z/Z' }, 'silverExpressed'],
    ['gray shows under dominant white', { W_DominantWhite: 'W20/w', G_Gray: 'G/g' }, 'grayPresent'],
    ['tobiano shows under dominant white', { W_DominantWhite: 'W/W20', TO_Tobiano: 'TO/to' }, 'tobianoPresent'],
    [
      'roan shows under gray and leopard',
      { G_Gray: 'G/G', LP_LeopardComplex: 'LP/lp', Rn_Roan: 'Rn/rn' },
      'classicRoanPresent',
    ],
    ['brindle shows under dominant white', { W_DominantWhite: 'W3/w', BR1_Brindle1: 'br1/n' }, 'brindlePresent'],
    ['matched pearl-slot cream', { Cr_Cream: 'Cr/n', Prl_Pearl: 'cr/prl' }, 'creamCopies'],
    [
      'EDXW on a black-pigment horse leaves its base alone',
      { E_Extension: 'E/e', A_Agouti: 'a/a', EDXW: 'EDXW2/n' },
      'basePigmentFamily',
    ],
  ])('%s', (_label, colorGenotype, name) => {
    const result = compare(colorGenotype);
    expect(channel(result, name).outcome).toBe('match');
    expect(result.channels.filter(c => c.outcome === 'unexpectedMismatch')).toEqual([]);
  });

  it('records EDXW1 and W20 independently; Eden White is never compared as a pattern', () => {
    const result = compare({ W_DominantWhite: 'W20/w', EDXW: 'EDXW1/n' });
    expect(channel(result, 'dominantWhitePresent')).toMatchObject({ outcome: 'match', legacy: true, molecular: true });
    expect(channel(result, 'edenWhitePresent')).toMatchObject({
      outcome: 'notComparable',
      molecular: true,
      reason: 'liveEngineHasNoEdenWhitePattern',
    });
  });
});

describe('expected legacy gaps', () => {
  it('every gap is named, explained and scoped to compared channels', () => {
    const names = comparedChannels.map(c => c.channel);
    expect(expectedLegacyGaps.map(g => g.name)).toEqual([
      'edxwActsAsExtension',
      'pearlSlotCreamUnreadByLiveEngine',
      'mushroomExpressedFromOneCopy',
      'mushroomShownOnNonRedBase',
    ]);
    for (const gap of expectedLegacyGaps) {
      expect(gap.reason).toEqual(expect.any(String));
      expect(gap.channels.every(c => names.includes(c))).toBe(true);
    }
  });

  // q415/q420: the live engine reads EDXW as Extension; molecularly it is a pattern only.
  it('edxwActsAsExtension: an e/e EDXW horse is bay or black live and red molecularly', () => {
    const bay = compare({ E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n', Z_Silver: 'Z/n' });
    expect(channel(bay, 'basePigmentFamily')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'edxwActsAsExtension',
      legacy: 'bay',
      molecular: 'red',
    });
    expect(channel(bay, 'silverExpressed')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'edxwActsAsExtension',
      legacy: true,
      molecular: false,
    });
    const black = compare({ E_Extension: 'e/e', A_Agouti: 'a/a', EDXW: 'EDXW1/EDXW3' });
    expect(channel(black, 'basePigmentFamily')).toMatchObject({ gap: 'edxwActsAsExtension', legacy: 'black' });
  });

  it('pearlSlotCreamUnreadByLiveEngine: a cream named only in the pearl slot', () => {
    const one = compare({ Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' });
    expect(channel(one, 'creamCopies')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'pearlSlotCreamUnreadByLiveEngine',
      legacy: 0,
      molecular: 1,
    });
    expect(channel(one, 'pearlCopies').outcome).toBe('match');
    const two = compare({ Cr_Cream: 'Cr/n', Prl_Pearl: 'cr/cr' });
    expect(channel(two, 'creamCopies')).toMatchObject({
      legacy: 1,
      molecular: 2,
      gap: 'pearlSlotCreamUnreadByLiveEngine',
    });
    const bothAdded = compare({ Cr_Cream: 'n/n', Prl_Pearl: 'cr/cr' });
    expect(channel(bothAdded, 'creamCopies')).toMatchObject({
      legacy: 0,
      molecular: 2,
      gap: 'pearlSlotCreamUnreadByLiveEngine',
    });
  });
});

/** A current-looking record whose genome came from a different genotype. */
function tampered(colorGenotype, genomeFrom) {
  const record = buildAppearanceGenomeRecord(genomeFrom, 'Mare');
  return compareAppearanceEquivalence({
    colorGenotype,
    sex: 'Mare',
    appearanceGenome: { ...record, sourceFingerprint: legacyGenotypeFingerprint(colorGenotype) },
  });
}

describe('dilution expression is compared, not only presence or copies', () => {
  it('mushroomExpressedFromOneCopy: one M copy is expressed live and a carrier molecularly', () => {
    const result = compare({ E_Extension: 'e/e', MFSD12_Mushroom: 'M/N' });
    expect(channel(result, 'mushroomExpression')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'mushroomExpressedFromOneCopy',
      legacy: 'expressed',
      molecular: 'carrier',
    });
    // Codex slice-3 round 3 added mushroomCopies. Old contract: no mushroom
    // channel matched this horse (expression was the only one). Both sides
    // carry one copy, so the dose matches; the expression difference stays the
    // named gap and is never reported as a match.
    expect(channel(result, 'mushroomCopies')).toMatchObject({ outcome: 'match', legacy: 1, molecular: 1 });
    expect(result.channels.filter(c => c.channel.startsWith('mushroom')).map(c => c.channel)).toEqual([
      'mushroomExpression',
      'mushroomCopies',
    ]);
  });

  it('two mushroom copies express on both sides on a red or bay base', () => {
    expect(channel(compare({ E_Extension: 'e/e', MFSD12_Mushroom: 'M/M' }), 'mushroomExpression')).toMatchObject({
      outcome: 'match',
      legacy: 'expressed',
      molecular: 'expressed',
    });
    expect(
      channel(compare({ E_Extension: 'E/e', A_Agouti: 'A/a', MFSD12_Mushroom: 'M/M' }), 'mushroomExpression'),
    ).toMatchObject({ outcome: 'match', molecular: 'expressed' });
  });

  // Codex round 2: the molecular state is compared as it is. Cryptic (MFSD12
  // acts on red pigment, hidden on black) is no longer rewritten to expressed.
  it('mushroomShownOnNonRedBase: two copies on a black coat are shown live and cryptic molecularly', () => {
    for (const colorGenotype of [
      { E_Extension: 'E/E', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/M' },
      { A_Agouti: 'a/a', MFSD12_Mushroom: 'M/M' },
    ]) {
      const result = compare(colorGenotype);
      expect(channel(result, 'mushroomExpression')).toMatchObject({
        outcome: 'expectedLegacyGap',
        gap: 'mushroomShownOnNonRedBase',
        legacy: 'expressed',
        molecular: 'cryptic',
      });
      expect(channel(result, 'basePigmentFamily')).toMatchObject({ outcome: 'match', molecular: 'black' });
    }
  });

  it('one mushroom copy on a black coat is the one-copy gap: the genome reads a carrier, not cryptic', () => {
    const result = compare({ E_Extension: 'E/E', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/N' });
    expect(channel(result, 'mushroomExpression')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'mushroomExpressedFromOneCopy',
      legacy: 'expressed',
      molecular: 'carrier',
    });
  });

  it('mushroom on a base the genome cannot read is not comparable, not a match', () => {
    for (const colorGenotype of [
      { E_Extension: 'E/x', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/M' },
      { E_Extension: 'E/E', A_Agouti: 'banana', MFSD12_Mushroom: 'M/M' },
    ]) {
      expect(channel(compare(colorGenotype), 'mushroomExpression')).toMatchObject({
        outcome: 'notComparable',
        reason: 'basePigmentUnresolved',
        legacy: 'expressed',
        molecular: 'unresolved',
      });
    }
  });

  it('the mushroom gap does not excuse a genome that lost a copy', () => {
    const result = tampered({ MFSD12_Mushroom: 'M/M' }, { MFSD12_Mushroom: 'M/N' });
    expect(channel(result, 'mushroomExpression')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 'expressed',
      molecular: 'carrier',
    });
  });

  // Codex slice-3 round 3: on a red or bay coat one and two mushroom copies
  // both read as expressed, so expression alone missed a gained copy.
  it.each([
    ['red', { E_Extension: 'e/e' }],
    ['bay', { E_Extension: 'E/e', A_Agouti: 'A/a' }],
  ])('a %s genome that gained a mushroom copy is an unexpected mismatch in mushroomCopies', (_base, coat) => {
    const result = tampered({ ...coat, MFSD12_Mushroom: 'M/N' }, { ...coat, MFSD12_Mushroom: 'M/M' });
    expect(channel(result, 'mushroomCopies')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 1,
      molecular: 2,
    });
  });

  it('a cream/pearl compound of unknown phase is not comparable, not a match', () => {
    const result = compare({ Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' });
    expect(channel(result, 'pearlExpression')).toMatchObject({
      outcome: 'notComparable',
      reason: 'phaseUnknown',
      legacy: 'expressed',
      molecular: 'phaseDependent',
    });
  });

  it('a cream/pearl compound whose trans phase is known compares normally', () => {
    expect(channel(compare({ Cr_Cream: 'Cr/n', Prl_Pearl: 'cr/prl' }), 'pearlExpression')).toMatchObject({
      outcome: 'match',
      legacy: 'expressed',
      molecular: 'expressed',
    });
    expect(channel(compare({ Prl_Pearl: 'prl/n' }), 'pearlExpression')).toMatchObject({
      outcome: 'match',
      legacy: 'carrier',
      molecular: 'carrier',
    });
  });

  it('a pearl-slot cream the live engine cannot see leaves its pearl a carrier live (same named gap)', () => {
    const result = compare({ Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' });
    expect(channel(result, 'pearlExpression')).toMatchObject({
      outcome: 'expectedLegacyGap',
      gap: 'pearlSlotCreamUnreadByLiveEngine',
      legacy: 'carrier',
      molecular: 'expressed',
    });
  });

  it('snowdrop and sunshine, one of each, of unknown phase are not comparable', () => {
    const result = compare({ Sdp_Snowdrop: 'sdp/n', Sun_Sunshine: 'sun/n' });
    for (const name of ['snowdropExpression', 'sunshineExpression']) {
      expect(channel(result, name)).toMatchObject({
        outcome: 'notComparable',
        reason: 'phaseUnknown',
        legacy: 'expressed',
        molecular: 'phaseDependent',
      });
    }
  });

  it('two snowdrops and one sunshine express on both sides', () => {
    const result = compare({ Sdp_Snowdrop: 'sdp/sdp', Sun_Sunshine: 'sun/n' });
    expect(channel(result, 'snowdropExpression')).toMatchObject({ outcome: 'match', molecular: 'expressed' });
    expect(channel(result, 'sunshineExpression')).toMatchObject({ outcome: 'match', molecular: 'expressed' });
  });

  // The live state holds copies only; the harness's expression reading of the
  // recessive SLC45A2 dilutions must agree with what the live engine names.
  it('the live expression reading agrees with the live engine on every plain colour', () => {
    const bases = [
      { E_Extension: 'e/e', A_Agouti: 'A/a' },
      { E_Extension: 'E/e', A_Agouti: 'A/a' },
      { E_Extension: 'E/e', A_Agouti: 'A+/a' },
      { E_Extension: 'E/e', A_Agouti: 'At/a' },
      { E_Extension: 'E/E', A_Agouti: 'a/a' },
    ];
    const pair = (allele, n) => ['n/n', `${allele}/n`, `${allele}/${allele}`][n];
    const disagreements = [];
    for (const base of bases) {
      for (const a of [0, 1, 2]) {
        for (const b of [0, 1, 2]) {
          const pearlHorse = { ...base, Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'][a], Prl_Pearl: pair('prl', b) };
          const sdpHorse = { ...base, Sdp_Snowdrop: pair('sdp', a), Sun_Sunshine: pair('sun', b) };
          const checks = [
            [pearlHorse, 'pearlExpression', 'Pearl'],
            [sdpHorse, 'snowdropExpression', 'Snowdrop'],
            [sdpHorse, 'sunshineExpression', 'Sunshine'],
          ];
          for (const [horse, field, word] of checks) {
            const named = dilutedColorName(horse, false).includes(word);
            if (named !== (projectLegacyBiology(horse)[field] === 'expressed')) {
              disagreements.push({ horse, field });
            }
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
  });
});

describe('gap predicates are narrow', () => {
  it('the EDXW silver exception does not hide a genome that lost its silver', () => {
    const horse = { E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n', Z_Silver: 'Z/n' };
    const result = tampered(horse, { ...horse, Z_Silver: 'n/n' });
    expect(channel(result, 'silverExpressed')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: true,
      molecular: false,
    });
    expect(channel(result, 'basePigmentFamily')).toMatchObject({ gap: 'edxwActsAsExtension' });
  });

  it('the EDXW base exception does not excuse a genome that lost a working Extension', () => {
    // Live is bay through its own E, not through EDXW; the genome says e/e.
    const result = tampered(
      { E_Extension: 'E/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n' },
      { E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n' },
    );
    expect(channel(result, 'basePigmentFamily')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 'bay',
      molecular: 'red',
    });
  });

  it('the EDXW silver exception does not excuse silver on a horse live reads non-red without EDXW', () => {
    const result = tampered(
      { E_Extension: 'E/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n', Z_Silver: 'Z/n' },
      { E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n', Z_Silver: 'Z/n' },
    );
    expect(channel(result, 'silverExpressed').outcome).toBe('unexpectedMismatch');
  });

  it('the black-coat mushroom gap does not excuse a genome whose black base the live engine does not share', () => {
    // Live reads a bay showing mushroom; the genome is black with cryptic mushroom.
    const result = tampered(
      { E_Extension: 'E/e', A_Agouti: 'A/a', MFSD12_Mushroom: 'M/M' },
      { E_Extension: 'E/e', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/M' },
    );
    expect(channel(result, 'basePigmentFamily').outcome).toBe('unexpectedMismatch');
    expect(channel(result, 'mushroomExpression')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 'expressed',
      molecular: 'cryptic',
    });
  });

  it('the black-coat mushroom gap does not excuse a genome with a different mushroom count', () => {
    // Live has one copy, so it is not the black-coat case; the genome gained one.
    const result = tampered(
      { E_Extension: 'E/E', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/N' },
      { E_Extension: 'E/E', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/M' },
    );
    expect(channel(result, 'mushroomExpression')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 'expressed',
      molecular: 'cryptic',
    });
  });

  it('the pearl-slot gap does not hide a second pearl-slot cream the genome lost', () => {
    // Codex round 2: the live slot names two creams; the record added only one.
    const result = tampered({ Cr_Cream: 'n/n', Prl_Pearl: 'cr/cr' }, { Cr_Cream: 'n/n', Prl_Pearl: 'cr/n' });
    expect(channel(result, 'creamCopies')).toMatchObject({ outcome: 'unexpectedMismatch', legacy: 0, molecular: 1 });
  });

  it('the pearl-slot gap needs the recorded pearl-slot creams to equal the live slot exactly', () => {
    // The record claims the slot held two creams (one matched, one added); the live slot names one.
    const colorGenotype = { Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' };
    const appearanceGenome = JSON.parse(JSON.stringify(buildAppearanceGenomeRecord(colorGenotype, 'Mare')));
    appearanceGenome.genome.legacyObservations.push({
      legacyLocus: 'Prl_Pearl',
      token: 'cr',
      count: 1,
      reason: 'pearlSlotCreamMatched',
    });
    const result = compareAppearanceEquivalence({ colorGenotype, sex: 'Mare', appearanceGenome });
    expect(result.status).toBe('compared');
    expect(channel(result, 'creamCopies').outcome).toBe('unexpectedMismatch');
    expect(channel(result, 'pearlExpression')).toMatchObject({
      outcome: 'unexpectedMismatch',
      legacy: 'carrier',
      molecular: 'expressed',
    });
  });

  it('the pearl-slot gap needs a cream actually named in the live pearl slot', () => {
    const result = tampered({ Cr_Cream: 'n/n', Prl_Pearl: 'prl/n' }, { Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' });
    expect(channel(result, 'creamCopies')).toMatchObject({ outcome: 'unexpectedMismatch', legacy: 0, molecular: 1 });
    expect(channel(result, 'pearlExpression').outcome).toBe('unexpectedMismatch');
  });
});

describe('records that are not comparable or not current', () => {
  it.each([
    ['an unreadable Extension', { E_Extension: 'E/x', Z_Silver: 'Z/n' }, ['basePigmentFamily', 'silverExpressed']],
    ['a malformed Agouti', { A_Agouti: 'banana' }, ['basePigmentFamily']],
    ['a malformed Eden White', { E_Extension: 'e/e', EDXW: 'EDXW1' }, ['basePigmentFamily', 'silverExpressed']],
    [
      'a pearl-slot cream beside a malformed Cream',
      { Cr_Cream: 42, Prl_Pearl: 'cr/prl' },
      ['creamCopies', 'pearlCopies', 'pearlExpression'],
    ],
  ])('%s leaves exactly its channels not comparable', (_label, colorGenotype, names) => {
    const result = compare(colorGenotype);
    const open = result.channels.filter(c => c.reason === 'legacyValueUnreadable').map(c => c.channel);
    expect(open.sort()).toEqual([...names].sort());
    expect(result.channels.filter(c => c.outcome === 'unexpectedMismatch')).toEqual([]);
  });

  it('a horse with an empty genotype has no live colour genetics to compare', () => {
    const result = compare({});
    expect(projectLegacyBiology({})).toBeNull();
    expect(result.channels.every(c => c.outcome === 'notComparable')).toBe(true);
  });

  it.each([
    ['missing', null, { E_Extension: 'E/e' }],
    ['stale', buildAppearanceGenomeRecord({ E_Extension: 'E/e' }, 'Mare'), { E_Extension: 'e/e' }],
    ['unreadable', { recordVersion: 1, status: 'converted' }, { E_Extension: 'E/e' }],
    ['quarantined', buildAppearanceGenomeRecord(['E/e'], 'Mare'), ['E/e']],
  ])('rejects a %s record without comparing', (reason, appearanceGenome, colorGenotype) => {
    expect(compareAppearanceEquivalence({ colorGenotype, sex: 'Mare', appearanceGenome })).toEqual(
      expect.objectContaining({ status: 'rejected', reason, channels: [] }),
    );
  });
});

describe('the harness catches a real disagreement', () => {
  // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day; both authorise
  // this change. Old contract: the game misread lp/LP, so it was the example here. New: it reads every spelling of LP,
  // and g/G, which it still misreads, is the example.
  it('the live engine reads lp/LP as one copy of LP, like the molecular side', () => {
    const result = compare({ LP_LeopardComplex: 'lp/LP' });
    expect(channel(result, 'leopardComplexPresent')).toMatchObject({
      outcome: 'match',
      legacy: true,
      molecular: true,
    });
  });

  it('a spelling the live engine misreads (g/G) is an unexpected mismatch', () => {
    const result = compare({ G_Gray: 'g/G' });
    expect(channel(result, 'grayPresent')).toMatchObject({
      outcome: 'unexpectedMismatch',
      rule: 'grayPresent',
      legacy: false,
      molecular: true,
    });
  });

  it('the EDXW gap does not excuse a base it does not predict', () => {
    const result = tampered(
      { E_Extension: 'e/e', A_Agouti: 'a/a', EDXW: 'EDXW1/n' },
      {
        E_Extension: 'e/e',
        A_Agouti: 'A/a',
        EDXW: 'EDXW1/n',
      },
    );
    // Live reads black; the genome's agouti predicts bay, so this is not the EDXW gap.
    expect(channel(result, 'basePigmentFamily')).toMatchObject({ outcome: 'unexpectedMismatch', legacy: 'black' });
  });

  it('the pearl-slot gap does not excuse a cream it did not add', () => {
    const result = tampered({ Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' }, { Cr_Cream: 'Cr/n', Prl_Pearl: 'cr/cr' });
    expect(channel(result, 'creamCopies')).toMatchObject({ outcome: 'unexpectedMismatch', legacy: 0, molecular: 2 });
  });

  it('a genome missing a pattern the live engine reads is caught', () => {
    const result = tampered({ TO_Tobiano: 'TO/to', G_Gray: 'G/g' }, { TO_Tobiano: 'to/to', G_Gray: 'G/g' });
    expect(channel(result, 'tobianoPresent').outcome).toBe('unexpectedMismatch');
    expect(channel(result, 'grayPresent').outcome).toBe('match');
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).

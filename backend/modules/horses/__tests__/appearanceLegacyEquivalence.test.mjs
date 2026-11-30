/**
 * Genetics slice 3 (Equoria-8xxnf): the dark equivalence harness between the
 * live colour engine and the molecular resolver. Biology only (owner q413).
 * Zero unexpected mismatches over every genotype the game generates or breeds
 * for every breed, every legacy allele pair the game can hold, targeted
 * multi-locus horses and a seeded fuzz; the two named legacy gaps
 * (edxwActsAsExtension, pearlSlotCreamUnreadByLiveEngine) fire only where they
 * predict; and the harness does catch a real disagreement. Pure; no database.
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
    expect(expectedLegacyGaps.map(g => g.name)).toEqual(['edxwActsAsExtension', 'pearlSlotCreamUnreadByLiveEngine']);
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
      ['creamCopies', 'pearlCopies'],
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
  it('a spelling the live engine misreads (lp/LP) is an unexpected mismatch', () => {
    const result = compare({ LP_LeopardComplex: 'lp/LP' });
    expect(channel(result, 'leopardComplexPresent')).toMatchObject({
      outcome: 'unexpectedMismatch',
      rule: 'leopardComplexPresent',
      legacy: false,
      molecular: true,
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

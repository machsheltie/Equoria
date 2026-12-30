/**
 * Sparse mane and tail (owner rulings Q-DESK-552 A 2026-12-09 and Q-DESK-830 A
 * 2026-12-17, Equoria-41k97; q338: a visible feature, not a coat color).
 *
 * New horses of the five spotted breeds get the feature at random, about 1 in 4.
 * Their foals inherit it: the same single roll depends on what the parents show
 * (owner ruling Q-DESK-1315 A 2026-12-30, Equoria-enm04, which replaced "never
 * inherited"). No other breed ever gets it. Pure generator, seeded rolls; the real
 * creation paths are in sparseManeAndTail.integration.test.mjs.
 */
import { describe, it, expect } from '@jest/globals';
import { generateMarkings, inheritMarkings } from '../services/markingGenerationService.mjs';
import { sparseManeTailBreeds, withSparseManeTail } from '../services/sparseManeTail.mjs';
import { foalBirthMarkings } from '../services/birthMarkings.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { countedRng, foalInput, founderPair, profiles } from './birthAppearanceTestUtils.mjs';

const spottedBreeds = ['Appaloosa', 'AraAppaloosa', 'Knabstrupper', 'Colorado Ranger', 'British Spotted Pony'];
const draws = 2000;
const rate = 0.25;
// 4 standard deviations of a binomial(2000, 0.25): about 78 horses.
const bound = 4 * Math.sqrt(draws * rate * (1 - rate));
const boundOf = share => 4 * Math.sqrt(draws * share * (1 - share));

// The foal's share for each pair of parents, written out here (Q-DESK-1315 A).
const bothSparse = 0.85;
const sparseAndFull = 0.45;
const bothFull = 0.05;
const sparseAndUnknown = 0.55;
const fullAndUnknown = 0.15;

/** A parent's stored look: true or false, or undefined for an older horse without the key. */
const showing = sparse => ({
  faceMarking: 'star',
  legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
  advancedMarkings: sparse === undefined ? {} : { sparseManeTailPresent: sparse },
  modifiers: {},
});
const unknown = null; // a parent without a stored look at all

/** Every kind of pair, both ways round, with the foal's share. */
const pairs = [
  ['both sparse', showing(true), showing(true), bothSparse],
  ['sparse sire, full dam', showing(true), showing(false), sparseAndFull],
  ['full sire, sparse dam', showing(false), showing(true), sparseAndFull],
  ['both full', showing(false), showing(false), bothFull],
  ['sparse sire, unknown dam', showing(true), unknown, sparseAndUnknown],
  ['unknown sire, sparse dam', unknown, showing(true), sparseAndUnknown],
  ['full sire, unknown dam', showing(false), unknown, fullAndUnknown],
  ['unknown sire, full dam', unknown, showing(false), fullAndUnknown],
  ['both unknown', unknown, unknown, rate],
  ['sparse sire, older dam without the key', showing(true), showing(undefined), sparseAndFull],
  ['older sire without the key, sparse dam', showing(undefined), showing(true), sparseAndFull],
  ['both older, without the key', showing(undefined), showing(undefined), bothFull],
];

/** How many of `draws` foals of these parents have the look. */
function sparseFoals(breed, sire, dam, rng) {
  let count = 0;
  for (let i = 0; i < draws; i++) {
    const foal = inheritMarkings(sire, dam, null, 'Bay', rng, null, {}, breed);
    count += foal.advancedMarkings.sparseManeTailPresent ? 1 : 0;
  }
  return count;
}

/** The markings without the look. */
function otherMarkings(markings) {
  const { sparseManeTailPresent, ...advancedMarkings } = markings.advancedMarkings;
  return { look: sparseManeTailPresent, rest: { ...markings, advancedMarkings } };
}

describe('sparse mane and tail (Equoria-41k97)', () => {
  it('the spotted breed list is exactly the five owner-ruled breeds', () => {
    expect([...sparseManeTailBreeds].sort()).toEqual([...spottedBreeds].sort());
  });

  it.each(spottedBreeds)('%s founders get it about 1 in 4 (within 4 sd)', breed => {
    const rng = seededRng(41001 + breed.length);
    let count = 0;
    for (let i = 0; i < draws; i++) {
      const markings = generateMarkings(null, 'Bay', rng, null, 'Mare', breed);
      expect(typeof markings.advancedMarkings.sparseManeTailPresent).toBe('boolean');
      if (markings.advancedMarkings.sparseManeTailPresent) {
        count++;
      }
    }
    expect(Math.abs(count - draws * rate)).toBeLessThan(bound);
  });

  // Old contract (Q-DESK-552 A, 830 A): two sparse parents gave the founder share.
  // New ruling (Q-DESK-1315 A): they pass the look on.
  it.each(spottedBreeds)('%s foals of two sparse parents get it at the inherited share (4 sd)', breed => {
    const rng = seededRng(41101 + breed.length);
    const count = sparseFoals(breed, showing(true), showing(true), rng);
    expect(Math.abs(count - draws * bothSparse)).toBeLessThan(boundOf(bothSparse));
  });

  it('a foal of parents with no markings falls back to the same roll', () => {
    const rng = seededRng(41201);
    let count = 0;
    for (let i = 0; i < draws; i++) {
      const foal = inheritMarkings(null, null, null, 'Bay', rng, null, {}, 'Appaloosa');
      if (foal.advancedMarkings.sparseManeTailPresent) {
        count++;
      }
    }
    expect(Math.abs(count - draws * rate)).toBeLessThan(bound);
  });

  it('no other breed ever gets it, as a founder or a foal, even from parents that have it', () => {
    const rng = seededRng(41301);
    const parent = { advancedMarkings: { sparseManeTailPresent: true }, modifiers: {} };
    for (const breed of ['Thoroughbred', 'Spotted Saddle horse', 'Morgan', null, undefined]) {
      for (let i = 0; i < 1500; i++) {
        const founder = generateMarkings(null, 'Bay', rng, null, 'Mare', breed);
        expect(founder.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
        const foal = inheritMarkings(parent, parent, null, 'Bay', rng, null, {}, breed);
        expect(foal.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
      }
    }
  });

  it('draws the roll last, so every other marking is unchanged for the same seed', () => {
    const withBreed = generateMarkings(null, 'Bay', seededRng(77), null, 'Mare', 'Appaloosa');
    const without = generateMarkings(null, 'Bay', seededRng(77), null, 'Mare');
    const { sparseManeTailPresent, ...otherAdvanced } = withBreed.advancedMarkings;
    expect(typeof sparseManeTailPresent).toBe('boolean');
    expect({ ...withBreed, advancedMarkings: otherAdvanced }).toEqual(without);
  });
});

describe('foals inherit a sparse mane and tail (Q-DESK-1315 A, Equoria-enm04)', () => {
  const plain = { advancedMarkings: { frostPresent: false } };
  const rollAt = (value, parents, breed = 'Appaloosa') =>
    withSparseManeTail(plain, breed, () => value, parents).advancedMarkings.sparseManeTailPresent;

  it.each(pairs)('%s: the one roll is held against that pair’s share', (_, sire, dam, share) => {
    for (const breed of spottedBreeds) {
      expect(rollAt(share - 1e-9, [sire, dam], breed)).toBe(true);
      expect(rollAt(share + 1e-9, [sire, dam], breed)).toBe(false);
    }
  });

  it('a horse without parents keeps the breed’s own share', () => {
    expect(rollAt(rate - 1e-9)).toBe(true);
    expect(rollAt(rate)).toBe(false);
  });

  it.each(spottedBreeds)('%s: two sparse parents, then one, then none (each within 4 sd)', breed => {
    const rng = seededRng(41401 + breed.length);
    const both = sparseFoals(breed, showing(true), showing(true), rng);
    const sireOnly = sparseFoals(breed, showing(true), showing(false), rng);
    const damOnly = sparseFoals(breed, showing(false), showing(true), rng);
    const none = sparseFoals(breed, showing(false), showing(false), rng);
    for (const [count, share] of [
      [both, bothSparse],
      [sireOnly, sparseAndFull],
      [damOnly, sparseAndFull],
      [none, bothFull],
    ]) {
      expect(Math.abs(count - draws * share)).toBeLessThan(boundOf(share));
    }
    expect(both).toBeGreaterThan(Math.max(sireOnly, damOnly));
    expect(Math.min(sireOnly, damOnly)).toBeGreaterThan(none);
  });

  it.each(pairs)('%s: exactly one draw in the five breeds, none in any other', (_, sire, dam) => {
    for (const breed of [...spottedBreeds, 'Thoroughbred', 'Pony of the Americas', null]) {
      const rng = countedRng(41501);
      const { advancedMarkings } = withSparseManeTail(plain, breed, rng, [sire, dam]);
      const isSpotted = spottedBreeds.includes(breed);
      expect(rng.draws).toBe(isSpotted ? 1 : 0);
      expect('sparseManeTailPresent' in advancedMarkings).toBe(isSpotted);
    }
  });

  it.each(pairs)('%s: it is the last draw, and nothing else about the foal moves', (_, sire, dam) => {
    for (let seed = 0; seed < 40; seed++) {
      const spotted = countedRng(seed);
      const other = countedRng(seed);
      const foal = inheritMarkings(sire, dam, null, 'Chestnut', spotted, null, {}, 'Appaloosa');
      const same = inheritMarkings(sire, dam, null, 'Chestnut', other, null, {}, 'Thoroughbred');
      expect(otherMarkings(foal).rest).toEqual(same);
      expect(spotted.draws).toBe(other.draws + 1);
      other(); // the roll itself: after it both sources stand at the same place
      expect(spotted()).toBe(other());
    }
  });

  it('no other breed ever gets it from its parents, and the parents are never changed', () => {
    const sire = Object.freeze(showing(true));
    const dam = Object.freeze(showing(true));
    const before = JSON.stringify([sire, dam]);
    for (const breed of ['Thoroughbred', 'Pony of the Americas', 'Walkaloosa', null, undefined]) {
      expect(rollAt(0, [sire, dam], breed)).toBeUndefined();
    }
    inheritMarkings(sire, dam, null, 'Bay', seededRng(1), null, {}, 'Appaloosa');
    expect(JSON.stringify([sire, dam])).toBe(before);
  });

  it.each([
    ['all sparse', () => true],
    ['all full', () => false],
  ])('a herd that starts %s settles near the breed’s own share', (_, start) => {
    const rng = seededRng(41601);
    let herd = Array.from({ length: draws }, start);
    const pick = () => showing(herd[Math.floor(rng() * herd.length)]);
    for (let generation = 0; generation < 40; generation++) {
      herd = herd.map(() => rollAt(rng(), [pick(), pick()]));
    }
    // A herd drifts a little from generation to generation: 4 sd of that is under 0.07.
    expect(Math.abs(herd.filter(Boolean).length / draws - rate)).toBeLessThan(0.07);
  });
});

describe('the birth code of the genetics switch follows the same rule (Equoria-enm04)', () => {
  /** A random source that remembers its last number: the roll, which comes last. */
  function rememberingRng(seed) {
    const source = seededRng(seed);
    const rng = () => {
      rng.last = source();
      return rng.last;
    };
    return rng;
  }
  const withLook = (parent, sparse) => ({
    ...parent,
    phenotype: {
      ...parent.phenotype,
      advancedMarkings: { ...parent.phenotype.advancedMarkings, sparseManeTailPresent: sparse },
    },
  });
  const withoutLooks = parent => ({ ...parent, phenotype: null });
  const births = 60;

  /** Every foal has the look exactly when its last live draw is under the share, and both answers occur. */
  function expectShare(share, makeFoal) {
    const looks = Array.from({ length: births }, (_, i) => {
      const rng = rememberingRng(41701 + i);
      const look = makeFoal(rng, 41701 + i);
      expect(look).toBe(rng.last < share);
      return look;
    });
    expect(new Set(looks).size).toBe(2);
  }

  const familiesOf = ({ sire, dam }) => [
    [bothSparse, { sire: withLook(sire, true), dam: withLook(dam, true) }],
    [sparseAndFull, { sire: withLook(sire, true), dam: withLook(dam, false) }],
    [sparseAndFull, { sire: withLook(sire, false), dam: withLook(dam, true) }],
    [bothFull, { sire: withLook(sire, false), dam: withLook(dam, false) }],
    [sparseAndUnknown, { sire: withLook(sire, true), dam: withoutLooks(dam) }],
    [sparseAndUnknown, { sire: withoutLooks(sire), dam: withLook(dam, true) }],
    [fullAndUnknown, { sire: withoutLooks(sire), dam: withLook(dam, false) }],
    [rate, { sire: withoutLooks(sire), dam: withoutLooks(dam) }],
  ];

  it('foalBirthMarkings', () => {
    for (const [share, { sire, dam }] of familiesOf(founderPair('Appaloosa', 41801))) {
      expectShare(share, (rng, seed) => {
        const { markings } = foalBirthMarkings({
          sire: { ...sire, ordinaryWhite: sire.appearanceTendencies.ordinaryWhite },
          dam: { ...dam, ordinaryWhite: dam.appearanceTendencies.ordinaryWhite },
          breedName: 'Appaloosa',
          breedGeneticProfile: profiles.get('Appaloosa'),
          colorName: 'Bay',
          colorGenotype: sire.colorGenotype,
          sex: 'Filly',
          rng,
          hiddenRng: seededRng(seed),
        });
        return markings.advancedMarkings.sparseManeTailPresent;
      });
    }
  });

  it('foalBirthAppearance: a foal of the new genetics', () => {
    const sources = new Set();
    for (const [share, pair] of familiesOf(founderPair('Knabstrupper', 41901)).slice(0, 4)) {
      expectShare(share, (rng, seed) => {
        const foal = foalBirthAppearance(foalInput('Knabstrupper', pair, seed, { rng }));
        sources.add(foal.source);
        return foal.phenotype.advancedMarkings.sparseManeTailPresent;
      });
    }
    expect([...sources]).toEqual(['new']);
  });

  it('foalBirthAppearance: a foal that falls back to today’s rules', () => {
    const pair = founderPair('Appaloosa', 42001);
    for (const [share, { sire, dam }] of familiesOf(pair)) {
      expectShare(share, (rng, seed) => {
        const older = { sire: { ...sire, appearanceTendencies: null }, dam };
        const foal = foalBirthAppearance(foalInput('Appaloosa', older, seed, { rng }));
        expect(foal.source).toBe('fallback');
        return foal.phenotype.advancedMarkings.sparseManeTailPresent;
      });
    }
    // A parent whose row is missing counts as an average horse of the breed.
    expectShare(sparseAndUnknown, (rng, seed) => {
      const alone = { sire: withLook(pair.sire, true), dam: null };
      const foal = foalBirthAppearance(foalInput('Appaloosa', alone, seed, { rng }));
      expect(foal.source).toBe('fallback');
      return foal.phenotype.advancedMarkings.sparseManeTailPresent;
    });
  });
});

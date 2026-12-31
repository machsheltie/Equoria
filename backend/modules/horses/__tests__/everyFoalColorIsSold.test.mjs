/**
 * No breed has a color or look that only its foals can have (Equoria-dklvd.1, Equoria-dklvd.3).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in those
 * colors as born foals", because all foundation stock comes from the store.
 *
 * Exact, on every breed file, without dice. For each gene: the pairs a new horse can have (a weight above 0, allowed, not
 * forbidden, not fatal), then every pair their descendants can have, all couples and all draws, through the real breed
 * restrictions, until nothing new appears. Both sets are named with the real namer. Three looks have no name of their own and
 * are added: two splash genes, two W20, two leopard copies. What foals have and new horses have not must equal the list in
 * foalOnlyColorsStillOpen.mjs, which later landings empty.
 *
 * The rule for the numbers, recorded once, here. Where new horses have one copy of a gene at share c and none has two:
 *   - the share without the gene stays, so every other coat keeps its share;
 *   - two copies get their natural share, q * q with q = 1 - sqrt(1 - c), but at least the minimum chance: 0.001, and never
 *     more than a fifth of c;
 *   - one copy gets what is left of c, so the total of carriers never rises.
 *
 * Limit: it covers the descendants of store horses of the same breed. An older owned horse with a gene that new horses of its
 * breed no longer have is outside it.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import {
  allelePairKey,
  buildDisallowedMap,
  canonicalAllelePair,
  isDisallowedCombination,
  isLethalCombination,
  splitAlleles,
} from '../services/allelePairRules.mjs';
import { enforceBreedRestrictions } from '../services/breedingColorInheritanceService.mjs';
import {
  dilutedColorName,
  dominantWhiteName,
  familyShadeNames,
  readState,
  whiteEnhancerCopies,
} from '../services/coatColorNaming.mjs';
import { coreLoci, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { noteWrongCreamName } from './doubleCreamsSold.mjs';
import { foalOnlyColorsStillOpen } from './foalOnlyColorsStillOpen.mjs';

const breedDir = new URL('../../../data/breeds/', import.meta.url);
const baseLoci = ['E_Extension', 'A_Agouti', 'EDXW'];
const dilutionLoci = [
  'Cr_Cream',
  'Prl_Pearl',
  'D_Dun',
  'Z_Silver',
  'Ch_Champagne',
  'MFSD12_Mushroom',
  'Sdp_Snowdrop',
  'Sun_Sunshine',
];

const readProfiles = () =>
  new Map(
    readdirSync(breedDir)
      .filter(file => file.endsWith('.txt'))
      .map(file => {
        const { name, profile } = parseBreedSourceFile(
          readFileSync(new URL(encodeURIComponent(file), breedDir), 'utf8'),
          file,
        );
        return [name.normalize('NFC'), profile];
      }),
  );

/** The pairs a new horse of the breed can have at a gene, each in its usual spelling. */
function pairsOfNewHorses(profile, forbidden, locus) {
  const allowed = profile.allowedAlleles?.[locus];
  const allowedKeys = allowed?.length > 0 ? new Set(allowed.map(allelePairKey)) : null;
  const canBe = pair =>
    !isLethalCombination(locus, pair) &&
    !isDisallowedCombination(forbidden, locus, pair) &&
    (allowedKeys === null || allowedKeys.has(allelePairKey(pair)));
  const weighted = Object.entries(profile.alleleWeights?.[locus] ?? {})
    .filter(([pair, weight]) => weight > 0 && canBe(pair))
    .map(([pair]) => pair);
  // Without a usable weight the generator takes the first allowed pair, then the plain one.
  const pairs = weighted.length > 0 ? weighted : [allowed?.find(canBe) ?? genericDefaults[locus] ?? 'n/n'];
  return new Set(pairs.map(pair => canonicalAllelePair(locus, pair)));
}

/** Every pair a foal of two such parents can have after the real breed restrictions. */
function pairsOfFoals(profile, forbidden, locus, sirePair, damPair) {
  const [sire, dam] = [splitAlleles(sirePair), splitAlleles(damPair)];
  return sire
    .flatMap(fromSire => dam.map(fromDam => canonicalAllelePair(locus, `${fromSire}/${fromDam}`)))
    .filter(pair => !isLethalCombination(locus, pair) && !isDisallowedCombination(forbidden, locus, pair))
    .map(
      pair =>
        enforceBreedRestrictions({ [locus]: pair }, profile, forbidden, {
          [locus]: { sire, dam },
        })[locus],
    );
}

/** The pairs of the new horses and of all their descendants: every couple, until no new pair appears. */
function pairsOfDescendants(profile, forbidden, locus, newHorses) {
  const known = new Set(newHorses);
  let before = 0;
  while (known.size > before) {
    before = known.size;
    const parents = [...known];
    for (const [i, sirePair] of parents.entries()) {
      for (const damPair of parents.slice(i)) {
        pairsOfFoals(profile, forbidden, locus, sirePair, damPair).forEach(pair => known.add(pair));
      }
    }
  }
  return known;
}

const pairsAt = (pairs, locus) => [...(pairs[locus] ?? [genericDefaults[locus] ?? 'n/n'])];

/** One pair for each way the real namer reads the gene, on this base coat. */
function pairsReadApart(pairs, locus, base) {
  const read = new Map(
    pairsAt(pairs, locus).map(pair => [JSON.stringify(readState({ ...base, [locus]: pair }, false)), pair]),
  );
  return [...read.values()];
}

const combine = (genotypes, locus, pairs) =>
  genotypes.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));

/**
 * The names of the horses that no gray, leopard, white or brindle covers. A horse whose name does not fit its own Creams goes
 * into `wrong`: two sets of names stay equal when a horse has the name of another one.
 */
function dilutedNames(pairs, wrong) {
  const bases = new Map(
    baseLoci
      .reduce((list, locus) => combine(list, locus, pairsAt(pairs, locus)), [{}])
      .map(base => [readState(base, false).base, base]),
  );
  const genotypes = [...bases.values()].flatMap(base =>
    dilutionLoci.reduce((list, locus) => combine(list, locus, pairsReadApart(pairs, locus, base)), [base]),
  );
  const roans = new Set(pairsAt(pairs, 'Rn_Roan').map(pair => pair !== 'rn/rn'));
  return genotypes.flatMap(genotype =>
    [...roans].map(roan => {
      const name = dilutedColorName(genotype, roan);
      noteWrongCreamName(wrong, { ...genotype, Rn_Roan: roan ? 'Rn/rn' : 'rn/rn' }, name);
      return name;
    }),
  );
}

/** Every color name these pairs can give, in the order in which one covers the other. */
function colorNames(pairs, wrong) {
  const names = [];
  const whites = pairsAt(pairs, 'W_DominantWhite').map(dominantWhiteName);
  names.push(...whites.filter(name => name !== null));
  const layers = [
    ['BR1_Brindle1', 'n/n', () => 'Brindle'],
    ['G_Gray', 'g/g', () => 'a gray coat'],
    ['LP_LeopardComplex', 'lp/lp', () => 'a leopard coat'],
  ];
  let isCovered = !whites.includes(null);
  for (const [locus, plain, nameOf] of layers) {
    if (!isCovered) {
      const here = pairsAt(pairs, locus);
      names.push(...here.filter(pair => pair !== plain).map(nameOf));
      isCovered = !here.includes(plain);
    }
  }
  return isCovered ? names : [...names, ...dilutedNames(pairs, wrong)];
}

/** The looks without a name of their own. */
function unnamedLooks(pairs) {
  const has = (locus, test) => pairsAt(pairs, locus).some(test);
  return [
    ['two splash genes', has('SW_SplashWhite', pair => !splitAlleles(pair).includes('n'))],
    ['two W20 copies', has('W_DominantWhite', pair => whiteEnhancerCopies(pair) === 2)],
    ['two leopard copies', has('LP_LeopardComplex', pair => pair === 'LP/LP')],
  ]
    .filter(([, isThere]) => isThere)
    .map(([look]) => look);
}

const looksOf = (pairs, wrong) => new Set([...colorNames(pairs, wrong), ...unnamedLooks(pairs)]);
const shadesOf = name => (familyShadeNames[name] ? Object.values(familyShadeNames[name]).flat() : [name]);

/**
 * The colors and looks a foal of the breed can have and a new horse can not, sorted. `wrong` gets every horse, sold or born,
 * whose name does not fit its own Creams.
 */
function foalOnlyLooks(profile, wrong = new Set()) {
  const forbidden = buildDisallowedMap(profile);
  const loci = [...new Set([...coreLoci, ...Object.keys(profile.allowedAlleles ?? {})])];
  const newHorses = Object.fromEntries(loci.map(locus => [locus, pairsOfNewHorses(profile, forbidden, locus)]));
  const descendants = Object.fromEntries(
    loci.map(locus => [locus, pairsOfDescendants(profile, forbidden, locus, newHorses[locus])]),
  );
  const sold = looksOf(newHorses, wrong);
  const missing = [...looksOf(descendants, wrong)].filter(look => !sold.has(look));
  return [...new Set(missing.flatMap(shadesOf))].sort();
}

const openByBreed = groups => new Map(groups.flatMap(({ foalOnly, breeds }) => breeds.map(breed => [breed, foalOnly])));

/** Every breed whose result is not what the open list says, with both. */
function differences(found, groups) {
  const open = openByBreed(groups);
  return [...new Set([...found.keys(), ...open.keys()])]
    .map(breed => ({ breed, foalOnly: found.get(breed) ?? [], listed: open.get(breed) ?? [] }))
    .filter(({ foalOnly, listed }) => JSON.stringify(foalOnly) !== JSON.stringify(listed));
}

/** The breed with these weights changed. */
const withWeights = (profile, locus, weights) => ({
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    [locus]: { ...profile.alleleWeights[locus], ...weights },
  },
});

describe('every color of a breed is sold (Equoria-dklvd)', () => {
  let profiles;
  let found;
  const wrongNames = new Map();

  beforeAll(() => {
    profiles = readProfiles();
    found = new Map(
      [...profiles].map(([breed, profile]) => {
        const wrong = new Set();
        const looks = foalOnlyLooks(profile, wrong);
        wrongNames.set(breed, [...wrong]);
        return [breed, looks];
      }),
    );
  }, 120000);

  it('reads every breed, and the open list names real breeds, each once', () => {
    expect(profiles.size).toBe(breedRosterCount);
    const listed = foalOnlyColorsStillOpen.flatMap(({ breeds }) => breeds);
    expect(listed.filter(breed => !profiles.has(breed))).toEqual([]);
    expect(listed.filter((breed, i) => listed.indexOf(breed) !== i)).toEqual([]);
    expect(foalOnlyColorsStillOpen.filter(({ foalOnly }) => foalOnly.length === 0)).toEqual([]);
  });

  it('has foal-only colors in exactly the breeds that are still open, and exactly those colors', () => {
    expect(differences(found, foalOnlyColorsStillOpen)).toEqual([]);
  });

  it('names every horse with two Creams, sold or born, for its own genes, and no other horse for two Creams', () => {
    expect(wrongNames.size).toBe(breedRosterCount);
    expect([...wrongNames].filter(([, wrong]) => wrong.length > 0)).toEqual([]);
  });

  it('reports the nine double cream colors of a Banker horse that is never sold with two Creams', () => {
    const banker = profiles.get('Banker horse');
    expect(foalOnlyLooks(withWeights(banker, 'Cr_Cream', { 'Cr/Cr': 0 }))).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('reports the splash look of a Banker horse that is never sold with two splash genes', () => {
    const banker = profiles.get('Banker horse');
    expect(foalOnlyLooks(withWeights(banker, 'SW_SplashWhite', { 'SW1/SW1': 0 }))).toEqual(['two splash genes']);
  });

  it('reports a fixed breed that stays in the open list, and an open breed that is taken out', () => {
    const breedsOf = groups => differences(found, groups).map(({ breed }) => breed);
    const fixedStays = [...foalOnlyColorsStillOpen, { foalOnly: ['Cremello'], breeds: ['Banker horse'] }];
    expect(breedsOf(fixedStays)).toEqual(['Banker horse']);
    const [first] = foalOnlyColorsStillOpen;
    const openTakenOut = foalOnlyColorsStillOpen.map(group =>
      group === first ? { ...group, breeds: group.breeds.slice(1) } : group,
    );
    expect(breedsOf(openTakenOut)).toEqual([first.breeds[0]]);
  });
});

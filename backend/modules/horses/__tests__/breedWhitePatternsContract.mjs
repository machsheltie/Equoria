/**
 * The owner-ruled white pattern genes of 20 breeds (Equoria-0nmvf; Q-DESK-969 A: a gene that a lab study found in horses of
 * the breed is on about 1 in 200 founders; Q-DESK-681 A: the same for a gene known from one or a few registered horses).
 * Written out here, never read from the seed files under test. Used by breedWhitePatternsCoatColors.test.mjs and
 * breedWhitePatterns.integration.test.mjs.
 *
 * Old contract: `before`. New contract: `after`. One copy only in a founder; foals may have two.
 *
 * Part two (Equoria-5faem; Q-DESK-681 A) is whitePatternPartTwo below. One breed is in both parts: the first migration
 * leaves it at the `after` of part one, and its seed file now holds the `after` of part two (whitePatternSeedState).
 *
 * Part three (Equoria-bbxnj; Q-DESK-969 A) is whitePatternPartThree. Five of its six breeds are in part one too; the Arabian
 * is not. For four of the five it changes another gene; the Thoroughbred gets two more white genes at the same place.
 *
 * Taken back since (Q-DESK-1301 A, 2026-12-30; it authorises the change of this contract): part three gave the Arabian frame
 * on 1 in 200 founders, from one unnamed horse in a study. New contract: no Arabian has it, until a named, registered one is
 * found. Part three still ends at its own `after`; a later migration takes the gene out, and whitePatternSeedState knows.
 */
const dominantWhite = 'W_DominantWhite';
const none = { pairs: ['w/w'], weights: { 'w/w': 1 } };
const w20Rarely = { pairs: ['w/w', 'W20/w'], weights: { 'w/w': 0.995, 'W20/w': 0.005 } };
const w20Only = { [dominantWhite]: { before: none, after: w20Rarely } };

export const whitePatternContract = {
  Adaev: w20Only,
  'American Miniature Horse': {
    [dominantWhite]: {
      before: { pairs: ['w/w', 'W13/w'], weights: { 'w/w': 0.9875, 'W13/w': 0.0125 } },
      after: {
        pairs: ['w/w', 'W13/w', 'W20/w'],
        weights: { 'w/w': 0.9825, 'W13/w': 0.0125, 'W20/w': 0.005 },
      },
    },
  },
  Andalusian: w20Only,
  Appaloosa: w20Only,
  'Chincoteague pony': w20Only,
  'Connemara pony': w20Only,
  'Dutch Warmblood': w20Only,
  Freiberger: w20Only,
  'Gypsy horse': w20Only,
  'Kazakh Horse': w20Only,
  Knabstrupper: w20Only,
  Kustanai: w20Only,
  'Kyrgyz Horse': w20Only,
  Lusitano: w20Only,
  'Menorquín horse': w20Only,
  'New Altai': w20Only,
  Oldenburger: {
    [dominantWhite]: {
      before: none,
      after: {
        pairs: ['w/w', 'W20/w', 'W22/w'],
        weights: { 'w/w': 0.99, 'W20/w': 0.005, 'W22/w': 0.005 },
      },
    },
  },
  Percheron: w20Only,
  'Selle Français': {
    ...w20Only,
    TO_Tobiano: {
      before: { pairs: ['to/to'], weights: { 'to/to': 1 } },
      after: { pairs: ['to/to', 'TO/to'], weights: { 'to/to': 0.995, 'TO/to': 0.005 } },
    },
  },
  Thoroughbred: {
    [dominantWhite]: {
      // W3/w stays allowed for foals of existing carriers and has no founder weight.
      before: { pairs: ['w/w', 'W3/w'], weights: { 'w/w': 1 } },
      after: { pairs: ['w/w', 'W3/w', 'W20/w'], weights: { 'w/w': 0.995, 'W20/w': 0.005 } },
    },
  },
};

export const whitePatternBreeds = Object.keys(whitePatternContract);

export const whitePatternPartTwo = {
  Freiberger: {
    [dominantWhite]: {
      before: w20Rarely,
      after: {
        pairs: ['w/w', 'W20/w', 'W1/w'],
        weights: { 'w/w': 0.99, 'W20/w': 0.005, 'W1/w': 0.005 },
      },
    },
  },
  'Icelandic horse': {
    [dominantWhite]: {
      before: none,
      after: {
        pairs: ['w/w', 'W8/w', 'W21/w'],
        weights: { 'w/w': 0.99, 'W8/w': 0.005, 'W21/w': 0.005 },
      },
    },
  },
};

const noSplash = { pairs: ['n/n'], weights: { 'n/n': 1 } };
const splashRarely = { pairs: ['n/n', 'SW1/n'], weights: { 'n/n': 0.995, 'SW1/n': 0.005 } };
const splashOnly = { SW_SplashWhite: { before: noSplash, after: splashRarely } };
const frameRarely = {
  before: { pairs: ['n/n'], weights: { 'n/n': 1 } },
  after: { pairs: ['n/n', 'O/n'], weights: { 'n/n': 0.995, 'O/n': 0.005 } },
};

export const whitePatternPartThree = {
  'American Miniature Horse': splashOnly,
  Arabian: { O_FrameOvero: frameRarely },
  'Dutch Warmblood': splashOnly,
  'Gypsy horse': splashOnly,
  Oldenburger: splashOnly,
  Thoroughbred: {
    [dominantWhite]: {
      before: whitePatternContract.Thoroughbred[dominantWhite].after,
      after: {
        pairs: ['w/w', 'W3/w', 'W20/w', 'W5/w', 'W22/w'],
        weights: { 'w/w': 0.985, 'W20/w': 0.005, 'W5/w': 0.005, 'W22/w': 0.005 },
      },
    },
    O_FrameOvero: frameRarely,
  },
};

/** What an owner ruling took out again after part three. */
export const whitePatternTakenBack = { Arabian: { O_FrameOvero: frameRarely.before } };

/** What a part one breed holds for one of its genes after parts one and two, where 20261228210000 checks it. */
export const whitePatternCheckedState = (breed, locus) =>
  (whitePatternPartTwo[breed]?.[locus] ?? whitePatternContract[breed][locus]).after;

/** What the seed file of a breed of any part holds today for one of its genes: the newest ruling. */
export const whitePatternSeedState = (breed, locus) =>
  whitePatternTakenBack[breed]?.[locus] ??
  whitePatternPartThree[breed]?.[locus]?.after ??
  whitePatternCheckedState(breed, locus);

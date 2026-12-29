/**
 * phenotypeCalculationService.mjs
 *
 * Pure-function service for calculating horse coat color phenotype from genotype.
 * Deterministic: same genotype always produces same phenotype output.
 *
 * Used by: horseRoutes.mjs (POST /horses)
 * Story: 31E-1b — Phenotype Calculation Engine
 */

import { pickShade } from './coatShade.mjs';
import { dilutedColorName, dominantWhiteName, familyShadeName } from './coatColorNaming.mjs';
import {
  drawLeopardName,
  familyRecord,
  familyWhiteOf,
  leopardGenes,
  leopardPatternNames,
  withUsualLeopardPairs,
} from './leopardPattern.mjs';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * djb2 hash for deterministic name and shade selection derived from genotype, mixed
 * by the murmur3 32-bit finalizer. Equoria-mgw17: raw djb2 never changes its low three
 * bits when only the case of a letter changes (a letter's upper and lower case differ
 * by 32, and 32 * 33^k is a multiple of 8), so every pick by `hash % n` collapsed to one
 * name for genotypes that differ only by allele case (E/e, LP/lp, G/g ...). The finalizer
 * spreads every input bit over every output bit. Returns a non-negative 32-bit integer.
 *
 * @param {string} str
 * @returns {number}
 */
function djb2Hash(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) + hash + str.charCodeAt(i);
    hash = hash & 0xffffffff; // keep 32-bit
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** The hash of a genotype's text, whatever the order of its genes. */
function genotypeHashOf(genotype) {
  const sorted = {};
  for (const locus of Object.keys(genotype).sort()) {
    sorted[locus] = genotype[locus];
  }
  return djb2Hash(JSON.stringify(sorted));
}

// ---------------------------------------------------------------------------
// Pattern overlays
// ---------------------------------------------------------------------------

/**
 * Appaloosa names for the full LP pattern (LP + PATN1), chosen by genotype hash. This list and the
 * next one only read back a coat without a roll. A new horse draws its name by its genes and its
 * family (leopardPattern.mjs, owner ruling Q-DESK-1252).
 */
export const appaloosaPatternNames = Object.freeze([
  'Blanket',
  'Leopard',
  'Heavy Snowflake Leopard',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Frost Roan Varnish',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
]);
/** Appaloosa names for the minimal LP pattern (LP without PATN1). */
export const appaloosaMinimalNames = Object.freeze(['Varnish Roan', 'Fewspot Leopard', 'Snowcap']);
/**
 * Grey names. A new horse rolls one of the nine slots; without a roll the genotype hash picks. Equoria-erfm: the first is the early-stage
 * default. Owner rulings q311 (2026-10-29): the owner's names, spelled grey; the
 * dark dapples merge into dapple grey and rose grey (portrait match q269). The
 * list keeps all nine slots so each genotype keeps the grey it had.
 */
export const greyColorNames = Object.freeze([
  'Dapple Grey',
  'Steel Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
  'Dapple Grey',
  'Light Dapple Grey',
  'Rose Grey',
  'Rose Grey',
]);

/**
 * Apply pattern overlays to the phenotype and name the color.
 * Patterns add boolean flags and may override colorName (dominant white, appaloosa,
 * grey, brindle). Roan is part of the diluted name (coatColorNaming.mjs) unless grey
 * or appaloosa hides it.
 *
 * @param {Object} genotype
 * @param {{ general: number, leopard: number }} hashes - pick a grey, or a leopard pattern, without a roll
 * @param {(() => number)|null} [rng] - rolls the grey or the leopard pattern instead (new horses)
 * @param {number} [familyWhite] - a foal's family lean, for the leopard pattern
 * @returns {Object} { colorName, isGrey, isRoan, isAppaloosa, isWhite, hasTobiano, hasFrameOvero, hasSabino, hasSplash, isBrindle, isFemaleOnly }
 */
function applyPatterns(genotype, hashes, rng = null, familyWhite = 0) {
  const result = {
    colorName: 'Unknown',
    isGrey: false,
    isRoan: false,
    isAppaloosa: false,
    isWhite: false,
    hasTobiano: false,
    hasFrameOvero: false,
    hasSabino: false,
    hasSplash: false,
    isBrindle: false,
    isFemaleOnly: false, // Equoria-er4n: split out of colorName parenthetical
  };

  // --- Dominant White (highest priority; q315 names; W20 alone is not white) ---
  // Equoria-a5x2w: W20 adds white to the markings (markingGenerationService)
  // and never names the color. No W20 flag is kept here: the phenotype goes to
  // the player, and W20 is seen only through the vet's test (q72, q164).
  const whiteName = dominantWhiteName(genotype.W_DominantWhite);
  if (whiteName) {
    result.colorName = whiteName;
    result.isWhite = true;
    return result; // White overrides all other patterns
  }

  // --- Appaloosa (LP_LeopardComplex) ---
  const leopard = leopardGenes(genotype);
  const hasLP = leopard.lpCopies > 0;

  // --- Grey --- (equal-weighted subtypes via hash)
  const g = genotype.G_Gray ?? 'g/g';
  const hasGrey = g === 'G/g' || g === 'G/G';

  // --- Roan: shows unless grey or appaloosa hides it ---
  const rn = genotype.Rn_Roan ?? 'rn/rn';
  result.isRoan = (rn === 'Rn/rn' || rn === 'Rn/Rn') && !hasGrey && !hasLP;

  if (hasGrey) {
    result.isGrey = true;
    result.isAppaloosa = hasLP;
    // A new horse rolls its grey: the genotype hash cannot reach every grey in a breed with few
    // genotypes (owner 2026-12-17 and 2026-12-22: every shade in every carrier).
    const greyIndex =
      typeof rng === 'function'
        ? Math.min(greyColorNames.length - 1, Math.floor(rng() * greyColorNames.length))
        : hashes.general % greyColorNames.length;
    result.colorName = greyColorNames[greyIndex];
  } else if (hasLP) {
    result.isAppaloosa = true;
    // Without a roll the hash draws from the same table, for a family that leans neither way.
    result.colorName =
      typeof rng === 'function'
        ? drawLeopardName(leopard, familyWhite, rng)
        : drawLeopardName(leopard, 0, () => hashes.leopard / 2 ** 32);
  } else {
    result.colorName = dilutedColorName(genotype, result.isRoan);
  }

  // --- Tobiano ---
  const to = genotype.TO_Tobiano ?? 'to/to';
  if (to === 'TO/to' || to === 'TO/TO') {
    result.hasTobiano = true;
  }

  // --- Frame Overo ---
  const o = genotype.O_FrameOvero ?? 'n/n';
  if (o === 'O/n' || o === 'O/O') {
    result.hasFrameOvero = true;
  }

  // --- Sabino1 ---
  const sb1 = genotype.SB1_Sabino1 ?? 'n/n';
  if (sb1 === 'SB1/n' || sb1 === 'SB1/SB1') {
    result.hasSabino = true;
  }

  // --- Splash White ---
  const sw = genotype.SW_SplashWhite ?? 'n/n';
  if (sw !== 'n/n') {
    result.hasSplash = true;
  }

  // --- Brindle ---
  // Equoria-er4n: '(Female)' parenthetical metadata moved out of colorName
  // into the isFemaleOnly flag — colorName is now just 'Brindle'.
  const br1 = genotype.BR1_Brindle1 ?? 'n/n';
  if (br1 !== 'n/n' && !result.isWhite) {
    result.isBrindle = true;
    result.isFemaleOnly = true;
    result.colorName = 'Brindle';
  }

  return result;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Calculate the full coat color phenotype from a horse's color genotype.
 * Deterministic: same genotype + same shadeBias always returns identical output,
 * unless a shadeRng is passed, which rolls the shade by its shadeBias weights, and the name of a
 * grey or leopard-spotted horse.
 *
 * @param {Object} genotype - colorGenotype from genotypeGenerationService
 * @param {Object|null} shadeBias - breed's shadeBias map (from breedGeneticProfile.shadeBias)
 * @param {(() => number)|null} [shadeRng] - rolls the shade by weight (new horses)
 * @param {number} [familyWhite] - a foal's family lean (familyWhiteOf), used only with a shadeRng
 * @returns {Object} phenotype
 */
export function calculatePhenotype(genotype, shadeBias = null, shadeRng = null, familyWhite = 0) {
  // Equoria-liy7c: full four-part JSONB guard. Adding the !Array.isArray check
  // (typeof [] === 'object') ensures an array-shaped colorGenotype on a legacy
  // row resolves to the safe 'Unknown' phenotype rather than silently reading
  // undefined locus keys off the array.
  if (
    !genotype ||
    typeof genotype !== 'object' ||
    Array.isArray(genotype) ||
    Object.keys(genotype).length === 0
  ) {
    return {
      colorName: 'Unknown',
      shade: 'standard',
      isGrey: false,
      isRoan: false,
      isAppaloosa: false,
      isWhite: false,
      hasTobiano: false,
      hasFrameOvero: false,
      hasSabino: false,
      hasSplash: false,
      isBrindle: false,
      isFemaleOnly: false,
    };
  }

  // Deterministic hashes for whatever is not rolled. A leopard pattern and its shade take the hash
  // of the genes with the leopard pairs in the usual order, so `lp/LP` reads as `LP/lp` does
  // (Equoria-yew2m); every other pick keeps the hash of the genes as they are stored.
  const genotypeHash = genotypeHashOf(genotype);
  const leopardHash = genotypeHashOf(withUsualLeopardPairs(genotype));

  // 1. Name the color: base, dilutions and pattern overlays
  const patterns = applyPatterns(
    genotype,
    { general: genotypeHash, leopard: leopardHash },
    shadeRng,
    familyWhite,
  );

  // 2. Select shade; a color family's shade picks the owner's name (Bay + dark = Mahogany Bay)
  const shadeHash = leopardPatternNames.includes(patterns.colorName) ? leopardHash : genotypeHash;
  const rolled = pickShade(patterns.colorName, shadeBias, shadeHash, shadeRng);
  const { colorName, shade } = familyShadeName(
    patterns.colorName,
    rolled.shade,
    genotypeHash,
    rolled.within,
  );

  return {
    colorName,
    shade,
    isGrey: patterns.isGrey,
    isRoan: patterns.isRoan,
    isAppaloosa: patterns.isAppaloosa,
    isWhite: patterns.isWhite,
    hasTobiano: patterns.hasTobiano,
    hasFrameOvero: patterns.hasFrameOvero,
    hasSabino: patterns.hasSabino,
    hasSplash: patterns.hasSplash,
    isBrindle: patterns.isBrindle,
    isFemaleOnly: patterns.isFemaleOnly,
  };
}

/**
 * calculatePhenotype for a new horse of a breed: its shade is rolled by the breed's
 * shade weights (owner ruling q277, 2026-10-29: every breed rolls shades by its
 * stated odds; the genotype hash followed a breed's few common genotypes instead).
 * A foal's leopard pattern leans toward its family's amount of white (Q-DESK-1252). The lean is
 * kept as `leopardFamily` for the horse's own foals when its coat shows a pattern or its family
 * leans; every other coat is stored without it.
 *
 * @param {Object} genotype
 * @param {Object|null} breedGeneticProfile
 * @param {() => number} [rng]
 * @param {{ sire?: object|null, dam?: object|null }|null} [parents] - a foal's parents, each with
 *   `colorGenotype` and `phenotype`
 * @returns {Object} phenotype
 */
export function calculateBreedPhenotype(
  genotype,
  breedGeneticProfile,
  rng = Math.random,
  parents = null,
) {
  const familyWhite = familyWhiteOf(parents);
  const phenotype = calculatePhenotype(
    genotype,
    breedGeneticProfile?.shadeBias ?? null,
    rng,
    familyWhite,
  );
  const isDrawn = typeof rng === 'function';
  if (isDrawn && (familyWhite !== 0 || leopardPatternNames.includes(phenotype.colorName))) {
    return { ...phenotype, leopardFamily: familyRecord(familyWhite) };
  }
  return phenotype;
}

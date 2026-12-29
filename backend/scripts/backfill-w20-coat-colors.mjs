/**
 * backfill-w20-coat-colors.mjs (Equoria-a5x2w)
 *
 * One-time data fix: owner ruling 2026-12-07 (Q-DESK-534), W20 adds white, it
 * does not make a white horse. Horses stored before the fix carry W20's old
 * names: W20/w was 'Dominant White', W20/W20 and W20 with another W allele were
 * 'Compound Dominant White' (the first engine named every W horse 'Dominant
 * White', and rename-coat-colors.mjs may have renamed that since). This gives
 * each stored W20 horse what a new horse with the same genes gets:
 *   - W20/w or W20/W20 alone: its own color, named and shaded as a new horse of
 *     its breed (the shade is rolled by the breed's shade odds, q277), isWhite
 *     false; only the keys the stored phenotype already has are written (a
 *     false flag the stored phenotype lacks stays absent), so a fixed horse has
 *     the keys of a horse of its time without W20;
 *   - W20 with another W allele: the other allele's name (Dominant White or
 *     Dominant White Sabino); the shade is kept;
 *   - the stored face and leg markings get W20's white steps
 *     (markingGenerationService.whiteEnhancementLevel); nothing else in the
 *     markings is re-rolled;
 *   - no W20 flag is written: the phenotype goes to the player, and W20 is
 *     seen only through the vet's test (q72, q164);
 *   - a W20/W20 horse gets the sabino-like body white the horse page shows
 *     (advancedMarkings.bodyWhitePresent true, owner Q-DESK-534 A 2026-12-08;
 *     markingWhiteEnhancer.hasW20BodyWhite), also when it already has its own
 *     color name (made after the ruling, before body white was recorded); no
 *     other horse gets the key, a false flag the stored phenotype lacks stays
 *     absent;
 *   - a white portrait that no longer fits the color is re-rolled for the new
 *     color (or cleared to the column default when the color has none).
 * A horse that also carries the leopard gene and would only now get a leopard
 * pattern keeps its whole record: a pattern is drawn once, when a horse is made
 * (Q-DESK-1252, Equoria-yew2m), and the older horses keep their looks. It is
 * counted as `keptLeopard`.
 * Only a horse still stored with its pre-ruling white name and markings
 * (markingWhiteEnhancer.hasPreW20WhiteName), or a W20/W20 horse without body
 * white, is changed; a fixed horse no longer has that name, or its markings
 * now carry W20's white, and a W20/W20 horse has its body white, so a second
 * run changes nothing. Each UPDATE runs in its own transaction and is guarded on
 * the phenotype and picture it read, so a row changed since it was read is
 * left alone.
 *
 * Usage (DATABASE_URL in the environment wins over backend/.env):
 *   Dry run:  node backend/scripts/backfill-w20-coat-colors.mjs
 *   Apply:    node backend/scripts/backfill-w20-coat-colors.mjs --apply
 */

import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import { calculateBreedPhenotype } from '../modules/horses/services/phenotypeCalculationService.mjs';
import { dominantWhiteName } from '../modules/horses/services/coatColorNaming.mjs';
import { keepsStoredCoat } from '../modules/horses/services/leopardPattern.mjs';
import {
  faceMarkingLadder,
  hasPreW20WhiteName,
  hasW20BodyWhite,
  legMarkingLadder,
  stepMarking,
  whiteEnhancementLevel,
} from '../modules/horses/services/markingWhiteEnhancer.mjs';
import {
  coatImageUrl,
  defaultHorseImageUrl,
} from '../modules/horses/services/coatImageService.mjs';

/** Phenotype keys calculatePhenotype owns (color name, shade and pattern flags). */
const colorKeys = Object.freeze([
  'colorName',
  'shade',
  'isGrey',
  'isRoan',
  'isAppaloosa',
  'isWhite',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'isFemaleOnly',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Whether the repair would name this horse from its genes although it carries the leopard gene:
 * it still has its pre-ruling white name, and W20 is its only W gene.
 *
 * @param {unknown} phenotype - horses.phenotype
 * @param {unknown} colorGenotype - horses.colorGenotype
 * @returns {boolean}
 */
function isKeptLeopard(phenotype, colorGenotype) {
  return (
    hasPreW20WhiteName(phenotype, colorGenotype) &&
    dominantWhiteName(colorGenotype.W_DominantWhite) === null &&
    keepsStoredCoat(phenotype, colorGenotype)
  );
}

/**
 * The fixed phenotype of one stored horse, or null when nothing changes (no
 * W20, already fixed, a leopard horse whose record is kept, or no stored phenotype).
 *
 * @param {unknown} phenotype - horses.phenotype
 * @param {unknown} colorGenotype - horses.colorGenotype
 * @param {object|null} breedGeneticProfile - the horse's breed profile
 * @param {() => number} rng - rolls the shade of a renamed color
 * @returns {object|null}
 */
export function w20FixedPhenotype(phenotype, colorGenotype, breedGeneticProfile, rng) {
  if (!isPlainObject(phenotype) || !isPlainObject(colorGenotype)) {
    return null;
  }
  if (isKeptLeopard(phenotype, colorGenotype)) {
    return null;
  }
  const rename = hasPreW20WhiteName(phenotype, colorGenotype);
  const addBodyWhite =
    hasW20BodyWhite(colorGenotype) && phenotype.advancedMarkings?.bodyWhitePresent !== true;
  if (!rename && !addBodyWhite) {
    return null;
  }
  const next = { ...phenotype };
  if (addBodyWhite) {
    next.advancedMarkings = {
      ...(isPlainObject(phenotype.advancedMarkings) ? phenotype.advancedMarkings : {}),
      bodyWhitePresent: true,
    };
  }
  if (!rename) {
    return next;
  }
  const whiteName = dominantWhiteName(colorGenotype.W_DominantWhite);
  if (whiteName === null) {
    const fresh = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, rng);
    for (const key of colorKeys) {
      if (Object.hasOwn(phenotype, key) || (fresh[key] !== false && fresh[key] !== undefined)) {
        next[key] = fresh[key];
      }
    }
  } else {
    next.colorName = whiteName;
    next.isWhite = true;
  }

  const level = whiteEnhancementLevel(colorGenotype);
  if (typeof next.faceMarking === 'string') {
    next.faceMarking = stepMarking(next.faceMarking, faceMarkingLadder, level);
  }
  if (isPlainObject(next.legMarkings)) {
    next.legMarkings = Object.fromEntries(
      Object.entries(next.legMarkings).map(([leg, marking]) => [
        leg,
        typeof marking === 'string' ? stepMarking(marking, legMarkingLadder, level) : marking,
      ]),
    );
  }
  return next;
}

/**
 * The picture the fixed horse should have, or null to keep the stored one: a
 * stored picture of the old color becomes the one of the new color.
 *
 * @param {string|null} breedName
 * @param {string|null} imageUrl
 * @param {object} oldPhenotype
 * @param {object} newPhenotype
 * @returns {string|null}
 */
export function w20FixedPortrait(breedName, imageUrl, oldPhenotype, newPhenotype) {
  const newPicture = coatImageUrl(breedName, newPhenotype);
  if (!imageUrl || imageUrl === newPicture || imageUrl !== coatImageUrl(breedName, oldPhenotype)) {
    return null;
  }
  return newPicture ?? defaultHorseImageUrl;
}

/**
 * Fix every stored W20 horse (optionally only the given ids).
 *
 * @param {{ apply?: boolean, horseIds?: number[]|null, rng?: () => number, log?: (msg: string) => void }} [options]
 * @returns {Promise<{ checked: number, fixed: number, portraits: number, unchanged: number, keptLeopard: number, skippedChanged: number, renames: Record<string, number> }>}
 */
export async function backfillW20CoatColors({
  apply = false,
  horseIds = null,
  rng = Math.random,
  log = console.log,
} = {}) {
  const scoped = Array.isArray(horseIds);
  const horses = await prisma.$queryRaw`
    SELECT h.id, h."imageUrl", h.phenotype, h."colorGenotype",
           b.name AS "breedName", b."breedGeneticProfile"
    FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
    WHERE h.phenotype IS NOT NULL
      AND h."colorGenotype"->>'W_DominantWhite' LIKE '%W20%'
      AND (${!scoped} OR h.id = ANY(${scoped ? horseIds : []}::int[]))
    ORDER BY h.id`;
  const result = {
    checked: horses.length,
    fixed: 0,
    portraits: 0,
    unchanged: 0,
    keptLeopard: 0,
    skippedChanged: 0,
    renames: {},
  };
  for (const horse of horses) {
    const next = w20FixedPhenotype(
      horse.phenotype,
      horse.colorGenotype,
      horse.breedGeneticProfile ?? null,
      rng,
    );
    if (!next) {
      result[isKeptLeopard(horse.phenotype, horse.colorGenotype) ? 'keptLeopard' : 'unchanged']++;
      continue;
    }
    const portrait = w20FixedPortrait(horse.breedName, horse.imageUrl, horse.phenotype, next);
    const key = `${horse.phenotype.colorName} -> ${next.colorName}`;
    result.renames[key] = (result.renames[key] ?? 0) + 1;
    if (!apply) {
      result.fixed++;
      result.portraits += portrait ? 1 : 0;
      continue;
    }
    const imageUrl = portrait ?? horse.imageUrl;
    const updated = await prisma.$transaction(
      tx => tx.$executeRaw`
        UPDATE horses SET phenotype = ${JSON.stringify(next)}::jsonb, "imageUrl" = ${imageUrl}
        WHERE id = ${horse.id}
          AND phenotype = ${JSON.stringify(horse.phenotype)}::jsonb
          AND "imageUrl" IS NOT DISTINCT FROM ${horse.imageUrl}`,
    );
    if (updated === 1) {
      result.fixed++;
      result.portraits += portrait ? 1 : 0;
    } else {
      result.skippedChanged++;
    }
  }
  log(
    `${apply ? 'Fixed' : 'Would fix'} ${result.fixed} of ${result.checked} W20 horses` +
      ` (${result.portraits} portraits, ${result.unchanged} unchanged,` +
      ` ${result.keptLeopard} leopard horses kept, ${result.skippedChanged} changed since read).`,
  );
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Any other option stops the script here.
  const { apply } = parseArgs({ options: { apply: { type: 'boolean', default: false } } }).values;
  backfillW20CoatColors({ apply })
    .then(result => {
      for (const [rename, count] of Object.entries(result.renames).sort((a, b) => b[1] - a[1])) {
        console.log(`  ${count}  ${rename}`);
      }
    })
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

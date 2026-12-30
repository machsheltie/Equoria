/**
 * backfill-horse-colors.mjs
 *
 * One-time script: gives a phenotype to every horse that has none, for horses
 * created before the color genetics system (Epic 31E).
 *
 * Equoria-k0d28 (GEN-09): a horse that already has a colorGenotype (a foal's
 * inherited genes) keeps it; only its phenotype is derived from it. A genotype
 * is generated only for a horse whose colorGenotype is empty. Each UPDATE runs
 * in its own transaction and is guarded in its WHERE clause, so a row changed
 * since it was read (phenotype set, or genotype written) is left alone.
 *
 * Safe to run multiple times — skips horses that already have phenotype set.
 *
 * A dry run writes nothing and prints how many horses would get which color. The coats are
 * rolled, so a real run gives similar coats, not these exact ones.
 *
 * Usage (any other option is refused):
 *   Dry run:  node backend/scripts/backfill-horse-colors.mjs --dry-run
 *   Write:    node backend/scripts/backfill-horse-colors.mjs
 */

import prisma from '../../packages/database/prismaClient.mjs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  generateGenotype,
  calculateBreedPhenotype,
  generateMarkings,
  buildAppearanceGenomeRecord,
} from '../modules/horses/index.mjs';

/**
 * Whether a stored colorGenotype carries genes (a non-empty object).
 *
 * @param {unknown} colorGenotype
 * @returns {boolean}
 */
function hasGenotype(colorGenotype) {
  return (
    colorGenotype !== null &&
    typeof colorGenotype === 'object' &&
    !Array.isArray(colorGenotype) &&
    Object.keys(colorGenotype).length > 0
  );
}

/**
 * A horse's known parents as the family lean reads them (Q-DESK-1252). Read when the horse's own
 * turn comes: horses are taken in id order, so a parent without a coat already has the one this
 * run gave it, or, in a dry run, the one it has in `planned`.
 */
async function readParents({ sireId, damId }, planned) {
  const ids = [sireId, damId].filter(Boolean);
  if (ids.length === 0) {
    return null;
  }
  const rows = await prisma.$queryRaw`
    SELECT id, phenotype, "colorGenotype" FROM horses WHERE id = ANY(${ids}::int[])
  `;
  const byId = id => planned.get(id) ?? rows.find(row => row.id === id) ?? null;
  return { sire: byId(sireId), dam: byId(damId) };
}

/**
 * Give a phenotype to every horse without one (optionally only the given ids).
 *
 * The shade is rolled by the breed's shade odds (owner ruling q277, 2026-10-29);
 * `shadeRng` is that roll's random source (Math.random unless a caller fixes it).
 *
 * With `dryRun` nothing is written; the counts and `colors` (horses by color name) say what a
 * run with the same rolls would do.
 *
 * @param {{ dryRun?: boolean, horseIds?: number[]|null, log?: (msg: string) => void, shadeRng?: () => number }} [options]
 * @returns {Promise<{ found: number, updated: number, keptGenotype: number, skipped: number, failed: number, colors: Record<string, number> }>}
 */
export async function backfillHorseColors({
  dryRun = false,
  horseIds = null,
  log = console.log,
  shadeRng = Math.random,
} = {}) {
  // Prisma's JSON null filter is complex; use raw SQL instead for reliability
  const horses = Array.isArray(horseIds)
    ? await prisma.$queryRaw`
        SELECT id, sex, "breedId", "colorGenotype", "sireId", "damId" FROM horses
        WHERE phenotype IS NULL AND id = ANY(${horseIds}::int[]) ORDER BY id
      `
    : await prisma.$queryRaw`
        SELECT id, sex, "breedId", "colorGenotype", "sireId", "damId" FROM horses
        WHERE phenotype IS NULL ORDER BY id
      `;

  log(
    `${dryRun ? 'DRY RUN (no writes). ' : ''}Found ${horses.length} horses without color data. Generating...`,
  );

  // Batch-fetch breed genetic profiles via raw SQL (avoids stale Prisma client schema issues)
  const breedIds = [...new Set(horses.map(h => h.breedId).filter(Boolean))];
  const breedProfileById = new Map();
  if (breedIds.length > 0) {
    const breeds = await prisma.$queryRaw`
      SELECT id, "breedGeneticProfile" FROM breeds WHERE id = ANY(${breedIds}::int[])
    `;
    for (const b of breeds) {
      breedProfileById.set(b.id, b.breedGeneticProfile);
    }
  }

  const result = {
    found: horses.length,
    updated: 0,
    keptGenotype: 0,
    skipped: 0,
    failed: 0,
    colors: {},
  };
  /** The coats a dry run has given so far, by horse id. */
  const planned = new Map();

  for (const horse of horses) {
    try {
      const breedGeneticProfile = horse.breedId
        ? (breedProfileById.get(horse.breedId) ?? null)
        : null;

      const keepGenotype = hasGenotype(horse.colorGenotype);
      const colorGenotype = keepGenotype
        ? horse.colorGenotype
        : generateGenotype(breedGeneticProfile);
      // q277: the shade is rolled by the breed's odds, as for any new horse.
      // Q-DESK-1252: a leopard pattern leans toward the horse's family, as for a new foal.
      const baseColor = calculateBreedPhenotype(
        colorGenotype,
        breedGeneticProfile,
        shadeRng,
        await readParents(horse, planned),
        // Q-DESK-1284 A: this horse is here already, so it gets no name that is for new horses only.
        { existingHorse: true },
      );
      // Equoria-9f1hr (Q-DESK-701 B): rolled from the breed, so the breed's
      // white-leg limit for the horse's sex applies.
      const markings = generateMarkings(
        breedGeneticProfile,
        baseColor.colorName,
        Math.random,
        colorGenotype,
        horse.sex,
      );
      const phenotype = { ...baseColor, ...markings };
      const count = () => {
        result.updated++;
        result.keptGenotype += keepGenotype ? 1 : 0;
        result.colors[phenotype.colorName] = (result.colors[phenotype.colorName] ?? 0) + 1;
      };
      if (dryRun) {
        planned.set(horse.id, { id: horse.id, colorGenotype, phenotype });
        count();
        continue;
      }
      const genotypeJson = JSON.stringify(colorGenotype);
      // Genetics slice 2: a generated genotype is written with its phased genome.
      const appearanceGenomeJson = JSON.stringify(
        buildAppearanceGenomeRecord(colorGenotype, horse.sex),
      );
      const phenotypeJson = JSON.stringify(phenotype);

      // Raw SQL since the Prisma client in packages/database may be stale.
      const changed = await prisma.$transaction(tx =>
        keepGenotype
          ? tx.$executeRaw`
              UPDATE horses
              SET phenotype = ${phenotypeJson}::jsonb
              WHERE id = ${horse.id}
                AND phenotype IS NULL
                AND "colorGenotype" = ${genotypeJson}::jsonb
            `
          : tx.$executeRaw`
              UPDATE horses
              SET "colorGenotype" = ${genotypeJson}::jsonb,
                  "appearanceGenome" = ${appearanceGenomeJson}::jsonb,
                  phenotype = ${phenotypeJson}::jsonb
              WHERE id = ${horse.id}
                AND phenotype IS NULL
                AND ("colorGenotype" IS NULL
                     OR "colorGenotype" = 'null'::jsonb
                     OR "colorGenotype" = '{}'::jsonb)
            `,
      );

      if (changed === 0) {
        result.skipped++;
        continue;
      }
      count();
      if (result.updated % 50 === 0) {
        log(`  ${result.updated}/${horses.length} updated...`);
      }
    } catch (err) {
      console.error(`  Failed to update horse ${horse.id}:`, err.message);
      result.failed++;
    }
  }

  log(
    `\nDone. ${dryRun ? 'Would update' : 'Updated'}: ${result.updated} (kept inherited genotype: ${result.keptGenotype}), ` +
      `Skipped (changed since read): ${result.skipped}, Failed: ${result.failed}`,
  );
  for (const [color, horsesOfIt] of Object.entries(result.colors).sort((a, b) => b[1] - a[1])) {
    log(`  ${horsesOfIt}  ${color}`);
  }
  return result;
}

// Equoria-5z0if: main-module guard. The backfill mutates Horse.colorGenotype/phenotype —
// must NOT run on bare import.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Any other option stops the script here, so a mistyped --dry-run never becomes a real run.
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
  backfillHorseColors({ dryRun: values['dry-run'] })
    .then(() => prisma.$disconnect())
    .catch(err => {
      console.error('Fatal error:', err);
      process.exit(1);
    });
}

/**
 * recolor-starter-horses.mjs (Equoria-wvdya)
 *
 * One-time, idempotent, SCOPED recolor of the legacy all-Bay starter horses.
 *
 * Context: before Equoria-mvrvb fixed NEW starter color generation, the
 * registration path minted every "<username>'s First Horse" with the fixed
 * GENERIC_DEFAULTS genotype — which always phenotypes as Bay. The canonical DB
 * still holds ~6877 of these all-Bay starter rows. mvrvb only fixed go-forward
 * generation; this script gives the EXISTING starters the same diverse,
 * game-coherent color distribution (GENERIC_STARTER_WEIGHTS) that new starters
 * now get.
 *
 * Why a separate script from 26qjf.5's re-roll:
 *   26qjf.5 re-rolls default-signature horses that HAVE a breed profile (reading
 *   breeds.breedGeneticProfile). Starter "First Horse" rows are BREEDLESS
 *   (breedId IS NULL), so 26qjf.5 skips them (skippedNoBreedProfile). This
 *   script handles exactly that breedless default-signature starter population
 *   via the no-profile generateGenotype(null) path.
 *
 * Scoping (CLAUDE.md Rule 2 — never touch real customized data):
 *   A row is recolored ONLY if ALL of these hold:
 *     - name matches the starter pattern  "%'s First Horse"
 *     - breedId IS NULL (a real bred/purchased horse has a breed)
 *     - colorGenotype is the default signature (all GENERIC_DEFAULTS; legacy
 *       17-locus rows missing Prl/BR1 count as default — see isDefaultSignature)
 *     - its stored color name is the old `Bay`, or it has no coat at all
 *   Any starter whose genotype is NOT default-signature (a tester/user already
 *   recolored it, or it carries real color data) is left UNTOUCHED, and so is one
 *   with any other name, whatever its genes say (Equoria-yew2m).
 *
 * Idempotency:
 *   A recolored starter is never called `Bay` (the game names every shade of bay),
 *   so a second run's filter excludes it → zero net change on re-run.
 *
 * Safety:
 *   - All writes are id-scoped single-row UPDATEs (never a bulk unscoped update),
 *     guarded on the coat and genes that were read: a starter changed since then
 *     is left alone.
 *   - --dry-run reports the candidate count + sample without writing.
 *   - Records BEFORE/AFTER distinct colorName counts for the starter population.
 *
 * Usage:
 *   node backend/scripts/recolor-starter-horses.mjs --dry-run
 *   node backend/scripts/recolor-starter-horses.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  generateGenotype,
  isDefaultSignature,
  calculateBreedPhenotype,
  generateMarkings,
  buildAppearanceGenomeRecord,
} from '../modules/horses/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Equoria-kfgep: isDefaultSignature lives in the shared helper module
// horses service defaultGenotypeSignature.mjs (with signatureOptionalLoci for
// the Prl/BR1 carve-out — loci added in Equoria-26qjf.1, missing keys on
// legacy starter rows treated as default since the wild-type IS 'n/n'). Import
// it and re-export so this module's local callers and its test keep working
// with the canonical single-source implementation.
export { isDefaultSignature };

/**
 * The new genes and coat of one starter: the no-profile starter distribution (the post-mvrvb
 * diverse path).
 *
 * @param {string} sex
 * @param {() => number} [rng]
 * @returns {{ colorGenotype: object, phenotype: object, appearanceGenome: object }}
 */
export function recoloredStarter(sex, rng = Math.random) {
  const colorGenotype = generateGenotype(null, rng);
  // Rolled as for any new horse: a leopard starter draws a pattern its genes allow (Q-DESK-1252),
  // but this horse is here already, so it gets no name that is for new horses only (Q-DESK-1284 A).
  const baseColor = calculateBreedPhenotype(colorGenotype, null, rng, null, {
    existingHorse: true,
  });
  const markings = generateMarkings(null, baseColor.colorName, rng, colorGenotype, sex);
  return {
    colorGenotype,
    phenotype: { ...baseColor, ...markings },
    // Genetics slice 2: the phased genome is written with the genotype, in the same UPDATE.
    appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
  };
}

/** Distinct colorName counts for the starter ("First Horse") population only. */
async function countStarterColors() {
  const rows = await prisma.$queryRaw`
    SELECT phenotype->>'colorName' AS color, COUNT(*)::int AS cnt
    FROM horses
    WHERE name LIKE '%''s First Horse' AND "breedId" IS NULL AND phenotype IS NOT NULL
    GROUP BY phenotype->>'colorName'
    ORDER BY cnt DESC
  `;
  return rows;
}

/** The one name the old starters were stored with. */
const oldStarterName = 'Bay';

/**
 * Recolor the stored starters the header names (optionally only among the given ids).
 *
 * @param {{ dryRun?: boolean, horseIds?: number[]|null, rng?: () => number, log?: (msg: string) => void }} [options]
 * @returns {Promise<{ scanned: number, recolored: number, skippedNonDefault: number, skippedOtherName: number, skippedChanged: number, failed: number }>}
 */
export async function recolorStarterHorses({
  dryRun = false,
  horseIds = null,
  rng = Math.random,
  log = console.log,
} = {}) {
  const scoped = Array.isArray(horseIds);
  // Candidate set: breedless starters with a non-null genotype. We filter to
  // default-signature in-memory (raw JSON-equality in SQL is brittle).
  const candidates = await prisma.$queryRaw`
    SELECT id, sex, "colorGenotype", phenotype
    FROM horses
    WHERE name LIKE '%''s First Horse'
      AND "breedId" IS NULL
      AND "colorGenotype" IS NOT NULL
      AND (${!scoped} OR id = ANY(${scoped ? horseIds : []}::int[]))
    ORDER BY id
  `;
  log(`\n  Scanning ${candidates.length} breedless starter horses for default signature...`);
  const result = {
    scanned: candidates.length,
    recolored: 0,
    skippedNonDefault: 0,
    skippedOtherName: 0,
    skippedChanged: 0,
    failed: 0,
  };
  for (const horse of candidates) {
    if (!isDefaultSignature(horse.colorGenotype)) {
      result.skippedNonDefault++;
      continue;
    }
    if (horse.phenotype !== null && horse.phenotype.colorName !== oldStarterName) {
      result.skippedOtherName++;
      continue;
    }
    try {
      const { colorGenotype, phenotype, appearanceGenome } = recoloredStarter(horse.sex, rng);
      if (!dryRun) {
        const read = horse.phenotype === null ? null : JSON.stringify(horse.phenotype);
        // id-scoped single-row update — never bulk/unscoped.
        const updated = await prisma.$executeRaw`
          UPDATE horses
          SET "colorGenotype" = ${JSON.stringify(colorGenotype)}::jsonb,
              "appearanceGenome" = ${JSON.stringify(appearanceGenome)}::jsonb,
              phenotype = ${JSON.stringify(phenotype)}::jsonb
          WHERE id = ${horse.id}
            AND phenotype IS NOT DISTINCT FROM ${read}::jsonb
            AND "colorGenotype" = ${JSON.stringify(horse.colorGenotype)}::jsonb
        `;
        if (updated !== 1) {
          result.skippedChanged++;
          continue;
        }
      }
      result.recolored++;
      if (result.recolored % 500 === 0) {
        log(`    ${result.recolored} recolored so far...`);
      }
    } catch (err) {
      result.failed++;
      console.error(`    [FAIL] horse ${horse.id}: ${err.message}`);
    }
  }
  return result;
}

async function run({ dryRun }) {
  const startedAt = new Date();
  console.log('\n=== recolor-starter-horses.mjs (Equoria-wvdya) ===');
  console.log(`  Started: ${startedAt.toISOString()}`);
  console.log(`  Mode: ${dryRun ? 'DRY RUN (no writes)' : 'WRITE'}`);

  const before = await countStarterColors();
  const beforeTotal = before.reduce((s, r) => s + r.cnt, 0);
  console.log(
    `\n  BEFORE — starter population: ${beforeTotal} horses, ${before.length} distinct colors`,
  );
  for (const row of before.slice(0, 10)) {
    console.log(`    ${row.color}: ${row.cnt}`);
  }

  const { scanned, recolored, skippedNonDefault, skippedOtherName, skippedChanged, failed } =
    await recolorStarterHorses({ dryRun });

  console.log(`\n  Recolored: ${recolored}${dryRun ? ' (would recolor — dry run)' : ''}`);
  console.log(
    `  Skipped (genotype already non-default — customization preserved): ${skippedNonDefault}`,
  );
  console.log(`  Skipped (has a color name of its own): ${skippedOtherName}`);
  console.log(`  Skipped (changed since it was read): ${skippedChanged}`);
  console.log(`  Failed: ${failed}`);

  const after = await countStarterColors();
  console.log(`\n  AFTER — starter population: ${after.length} distinct colors`);
  for (const row of after.slice(0, 12)) {
    console.log(`    ${row.color}: ${row.cnt}`);
  }

  // Audit log
  const finishedAt = new Date();
  const summary = {
    issue: 'Equoria-wvdya',
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt - startedAt,
    dryRun,
    candidatesScanned: scanned,
    recolored,
    skippedNonDefault,
    skippedOtherName,
    skippedChanged,
    failed,
    before,
    after,
    distinctColorCountBefore: before.length,
    distinctColorCountAfter: after.length,
  };
  const logDir = join(__dirname, '..', 'logs');
  const logFile = join(
    logDir,
    `recolor-starter-horses-${finishedAt.toISOString().replace(/[:.]/g, '-')}.log.json`,
  );
  try {
    mkdirSync(logDir, { recursive: true });
    writeFileSync(logFile, JSON.stringify(summary, null, 2));
    console.log(`\n  Audit log written: ${logFile}`);
  } catch (err) {
    console.error(`  Failed to write audit log: ${err.message}`);
  }

  console.log('\n=== Complete ===\n');
  await prisma.$disconnect();
}

// Run only when invoked directly (not when imported by a test).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Any other option stops the script here, so a mistyped --dry-run never becomes a real run.
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
  run({ dryRun: values['dry-run'] }).catch(async err => {
    console.error('Fatal:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
}

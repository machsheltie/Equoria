/**
 * backfill-appearance-markings.mjs
 *
 * Genetics Equoria-8xxnf.13: adds the dark ordinary-white block and the
 * permanent development block (seed and saved face and leg masks) to hidden
 * appearance-tendency records written before they existed. Run it after
 * backfill-appearance-tendencies.mjs (a horse needs a current tendency record
 * first). Dark: nothing in the game reads the blocks before the cutover.
 *
 *   - A current record without the blocks is an existing horse: a starting
 *     horse for the model (no replay of past generations). Its blocks are
 *     seeded from the marking words it shows (backend/modules/horses/
 *     services/appearanceMarkingRecord.mjs, buildLegacySeedOrdinaryWhite):
 *     breed priors from its breed's marking data, conditioned so its saved
 *     masks read as exactly those words, every region 'legacyInferred'. The
 *     phenotype is never rewritten, so nothing a player sees changes. A horse
 *     with no readable marking words gets a quarantined block (never a guess).
 *   - A foal whose block waits for its parents' blocks is finished once both
 *     have current ones (buildLateInheritedOrdinaryWhite, relatedness from the
 *     pedigree), conditioned on its own words. A parent still without one
 *     leaves it waiting.
 *   - Everything else in the record is copied exactly. Quarantined, missing
 *     and unreadable records are left alone (unreadable ones are reported),
 *     and so are blocks this code cannot read (they may be a newer model's).
 *   - Saved masks are never redrawn: a horse that has the blocks is skipped.
 *
 *   - Dry run by default; `--apply` writes, and only together with
 *     `--confirm-database=<name>` naming the database it would write to (the
 *     pigment backfill's guard).
 *   - Deterministic: draws are seeded from the seed and the horse id, so the
 *     dry run and the apply compute the same blocks.
 *   - `--seed=<text>` is required: this code is public and a draw follows from
 *     the horse's number, so the seed keeps it secret. Use the SAME long random
 *     text for every appearance script on one database. Keep it in the vault,
 *     never on a bead. This script never prints it.
 *   - Each write is one id-scoped UPDATE guarded by the record, phenotype,
 *     colour genotype, breed and breed marking data it read, so a horse
 *     changed since it was read is skipped.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env, which is
 * the live game database: do NOT run --apply there or on production without
 * the owner's go-ahead):
 *   node backend/scripts/backfill-appearance-markings.mjs --seed=<text>          # dry run
 *   node backend/scripts/backfill-appearance-markings.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, never the seed or a value.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/index.mjs';
import {
  awaitsParentOrdinaryWhite,
  buildLateInheritedOrdinaryWhite,
  buildLegacySeedOrdinaryWhite,
} from '../modules/horses/services/appearanceMarkingRecord.mjs';
import { pedigreeInbreeding } from '../modules/horses/services/appearancePigmentModel.mjs';
import { fetchPedigreeGraph } from '../modules/horses/services/pedigreeWalker.mjs';
import {
  requireSeed,
  seededHorseId,
  seededRunConfirmation,
} from './backfill-appearance-pigment.mjs';

const listedIdLimit = 50;
const pedigreeGenerations = 6;

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    notCurrent: 0,
    unreadableKept: 0,
    unreadableBlocksKept: 0,
    alreadyHasBlocks: 0,
    seeded: 0,
    quarantined: 0,
    awaitingParents: 0,
    lateInherited: 0,
    stillAwaitingParents: 0,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    quarantinedIds: [],
    stillAwaitingParentIds: [],
    unreadableIds: [],
    unreadableBlockIds: [],
    failedIds: [],
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

const parsed = text => (text === null || text === undefined ? null : JSON.parse(text));

/** The parents' current ordinary-white blocks (read now: a parent may have been written earlier in this run). */
async function parentBlocks(client, horse) {
  const parentIds = [horse.sireId, horse.damId].filter(Number.isInteger);
  const rows = parentIds.length
    ? await client.$queryRaw`
        SELECT id, "appearanceTendencies"::text AS "tendenciesText"
        FROM horses WHERE id = ANY(${parentIds}::int[])
      `
    : [];
  const blockOf = id => {
    const row = rows.find(candidate => candidate.id === id);
    const read = readAppearanceTendencyRecord(parsed(row?.tendenciesText));
    return read.state === 'current' ? (read.record.ordinaryWhite ?? null) : null;
  };
  return { sire: blockOf(horse.sireId), dam: blockOf(horse.damId) };
}

async function planWaitingFoal(client, horse, stored, seed, summary) {
  summary.awaitingParents++;
  const parents = await parentBlocks(client, horse);
  const graph = await fetchPedigreeGraph(
    [horse.sireId, horse.damId].filter(Number.isInteger),
    pedigreeGenerations,
    {},
    client,
  );
  const built = buildLateInheritedOrdinaryWhite({
    horseId: seededHorseId(seed, horse.id),
    sireBlock: parents.sire,
    damBlock: parents.dam,
    colorGenotype: parsed(horse.genotypeText),
    liveMarkings: parsed(horse.phenotypeText),
    relatedness: {
      sireInbreeding: pedigreeInbreeding(graph, horse.sireId),
      damInbreeding: pedigreeInbreeding(graph, horse.damId),
    },
  });
  if (awaitsParentOrdinaryWhite(built.ordinaryWhite)) {
    summary.stillAwaitingParents++;
    listId(summary.stillAwaitingParentIds, horse.id);
    return null;
  }
  if (built.ordinaryWhite.status === 'current') {
    summary.lateInherited++;
  } else {
    summary.quarantined++;
    listId(summary.quarantinedIds, horse.id);
  }
  return withBlocks(stored, built);
}

/** The stored record (exactly as stored, unreadable blocks included) plus the new blocks. */
function withBlocks(stored, { ordinaryWhite, development }) {
  return { ...stored, ordinaryWhite, ...(development && { development }) };
}

/** Plan one horse: the record to write, or null. */
async function planHorse(client, horse, seed, summary) {
  const stored = parsed(horse.tendenciesText);
  const read = readAppearanceTendencyRecord(stored);
  if (read.state === 'unreadable') {
    summary.unreadableKept++;
    listId(summary.unreadableIds, horse.id);
    return null;
  }
  if (read.state !== 'current') {
    summary.notCurrent++;
    return null;
  }
  if (read.ignoredOrdinaryWhite) {
    // Never overwrite blocks this code cannot read (they may be a newer model's).
    summary.unreadableBlocksKept++;
    listId(summary.unreadableBlockIds, horse.id);
    return null;
  }
  if (Object.hasOwn(read.record, 'ordinaryWhite')) {
    if (awaitsParentOrdinaryWhite(read.record.ordinaryWhite)) {
      return planWaitingFoal(client, horse, stored, seed, summary);
    }
    summary.alreadyHasBlocks++;
    return null;
  }
  const built = buildLegacySeedOrdinaryWhite({
    horseId: seededHorseId(seed, horse.id),
    markingBias: parsed(horse.markingBiasText),
    colorGenotype: parsed(horse.genotypeText),
    phenotype: parsed(horse.phenotypeText),
  });
  if (built.ordinaryWhite.status === 'current') {
    summary.seeded++;
  } else {
    summary.quarantined++;
    listId(summary.quarantinedIds, horse.id);
  }
  return withBlocks(stored, built);
}

function writeRecord(client, horse, record) {
  // jsonb is compared as its canonical text, so a record changed since the read never matches.
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb
    WHERE id = ${horse.id}
      AND "appearanceTendencies"::text = ${horse.tendenciesText}::text
      AND phenotype::text IS NOT DISTINCT FROM ${horse.phenotypeText}::text
      AND "colorGenotype"::text IS NOT DISTINCT FROM ${horse.genotypeText}::text
      AND "breedId" IS NOT DISTINCT FROM ${horse.breedId}::int
      AND (SELECT (b."breedGeneticProfile" -> 'markingBias')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.markingBiasText}::text
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  return Array.isArray(horseIds)
    ? client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h.phenotype::text AS "phenotypeText",
               h."colorGenotype"::text AS "genotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               (b."breedGeneticProfile" -> 'markingBias')::text AS "markingBiasText"
        FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
        WHERE h.id > ${afterId} AND h.id = ANY(${horseIds}::int[])
        ORDER BY h.id LIMIT ${batchSize}
      `
    : client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h.phenotype::text AS "phenotypeText",
               h."colorGenotype"::text AS "genotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               (b."breedGeneticProfile" -> 'markingBias')::text AS "markingBiasText"
        FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
        WHERE h.id > ${afterId}
        ORDER BY h.id LIMIT ${batchSize}
      `;
}

/**
 * @param {{ seed: string, client?: object, apply?: boolean, batchSize?: number,
 *   horseIds?: number[]|null, log?: (msg: string) => void }} options
 * @returns {Promise<object>} the summary
 */
export async function backfillAppearanceMarkings({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
}) {
  requireSeed(seed, 'backfillAppearanceMarkings');
  const summary = emptySummary(apply);
  let afterId = 0;
  for (;;) {
    const horses = await readBatch(client, afterId, batchSize, horseIds);
    if (horses.length === 0) {
      break;
    }
    afterId = horses[horses.length - 1].id;
    for (const horse of horses) {
      summary.scanned++;
      const record = await planHorse(client, horse, seed, summary);
      if (record === null || !apply) {
        continue;
      }
      try {
        const changed = await writeRecord(client, horse, record);
        if (changed === 0) {
          summary.changedDuringRun++;
        } else {
          summary.written++;
        }
      } catch (error) {
        summary.failed++;
        listId(summary.failedIds, horse.id);
        log(`horse ${horse.id}: write failed (${error.code ?? error.name})`);
      }
    }
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  const { ok, apply, seed, message } = seededRunConfirmation({
    argv: process.argv.slice(2),
    databaseUrl: process.env.DATABASE_URL,
  });
  console.log(message);
  if (!ok) {
    process.exitCode = 1;
    await prisma.$disconnect();
    return;
  }
  try {
    const summary = await backfillAppearanceMarkings({ seed, apply });
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`backfill-appearance-markings failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

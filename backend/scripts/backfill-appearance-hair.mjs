/**
 * backfill-appearance-hair.mjs
 *
 * Genetics Equoria-8xxnf.33 (follow-up to Equoria-8xxnf.16, owner ruling
 * Q-DESK-643 A: hair is fixed at birth from the parents): gives horses that
 * existed before hair genetics a hidden hair block, finishes foals whose hair
 * block was stored quarantined because a parent had none, and tells the
 * record's problems list about every quarantined hair block. Run by the
 * orchestrator at the cutover (Equoria-8xxnf.17/.18) and never earlier: dark,
 * nothing in the game reads the block before then. Run it after
 * backfill-appearance-tendencies.mjs (a horse needs a current tendency record
 * first) and after backfill-appearance-pigment.mjs.
 *
 *   - A current record with no hair block is an existing horse: a starting
 *     horse for the hair model (no replay of past generations). Its block is
 *     drawn as a founder around its breed's sourced hair priors on a stream
 *     made from the secret seed and its number (buildLegacySeedHairBlock); a
 *     failure is stored as a quarantined block, with its problems entry.
 *   - A foal whose hair block waits for its parents' blocks is finished once
 *     both have current ones (buildLateInheritedHairBlock, relatedness from
 *     the pedigree). A parent still without one leaves it waiting.
 *   - Every quarantined hair block must be named in the record's own problems
 *     list (code hairBlockQuarantined). Records written before that rule get
 *     the entry added; nothing else about the block changes.
 *   - Everything else stored in the record (tendencies, pigment, ordinary
 *     white, development) is copied exactly. A horse that already has a
 *     readable hair block is otherwise left alone: hair never changes after
 *     birth. Missing, quarantined and unreadable tendency records are left
 *     alone (unreadable ones are reported), and so is a hair block this code
 *     cannot read (it may be a newer model's).
 *
 *   - Dry run by default; `--apply` writes, and only together with
 *     `--confirm-database=<name>` naming the database it would write to.
 *   - Deterministic and idempotent: a draw follows from the seed and the horse
 *     number, and a second run finds nothing left to change.
 *   - Each write is one id-scoped UPDATE inside a transaction, guarded by the
 *     record, breed and breed hair priors it read, so a horse changed since
 *     it was read is skipped.
 *
 * The seed: this code is public, so a draw made from the horse's number alone
 * could be worked out by anyone. `--seed=<text>` is required for every run, dry
 * runs included. Use a long random text, and the SAME one for every run on one
 * database, rehearsal included. Keep it in the vault, never on a bead. This
 * script never prints it.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env, which is
 * the live game database: only the orchestrator runs --apply there):
 *   node backend/scripts/backfill-appearance-hair.mjs --seed=<text>          # dry run
 *   node backend/scripts/backfill-appearance-hair.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials, the seed or a value.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/index.mjs';
import {
  awaitsParentHair,
  buildLateInheritedHairBlock,
} from '../modules/horses/services/appearanceHairModel.mjs';
import { pedigreeInbreeding } from '../modules/horses/services/appearancePigmentModel.mjs';
import {
  buildLegacySeedHairBlock,
  hairQuarantineProblemCode,
  withHairBlock,
} from '../modules/horses/services/appearanceTendencyRecord.mjs';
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
    unreadableHairKept: 0,
    alreadyHasHair: 0,
    seeded: 0,
    quarantined: 0,
    awaitingParents: 0,
    lateInherited: 0,
    stillAwaitingParents: 0,
    problemEntryAdded: 0,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    quarantinedIds: [],
    stillAwaitingParentIds: [],
    unreadableIds: [],
    unreadableHairIds: [],
    failedIds: [],
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

const parsed = text => (text === null || text === undefined ? null : JSON.parse(text));

const hasProblemEntry = record =>
  Array.isArray(record.problems) &&
  record.problems.some(problem => problem?.code === hairQuarantineProblemCode);

/** The parents' current hair blocks (read now: a parent may have been written earlier in this run). */
async function parentHairs(client, horse) {
  const parentIds = [horse.sireId, horse.damId].filter(Number.isInteger);
  const rows = parentIds.length
    ? await client.$queryRaw`
        SELECT id, "appearanceTendencies"::text AS "tendenciesText"
        FROM horses WHERE id = ANY(${parentIds}::int[])
      `
    : [];
  const hairOf = id => {
    const row = rows.find(candidate => candidate.id === id);
    const read = readAppearanceTendencyRecord(parsed(row?.tendenciesText));
    return read.state === 'current' ? (read.record.hair ?? null) : null;
  };
  return { sire: hairOf(horse.sireId), dam: hairOf(horse.damId) };
}

/** A waiting foal's finished block, or its own block while a parent still has none. */
async function finishWaitingFoal(client, horse, hair, seed, summary) {
  summary.awaitingParents++;
  const parents = await parentHairs(client, horse);
  const graph = await fetchPedigreeGraph(
    [horse.sireId, horse.damId].filter(Number.isInteger),
    pedigreeGenerations,
    {},
    client,
  );
  const late = buildLateInheritedHairBlock({
    horseId: seededHorseId(seed, horse.id),
    sireHair: parents.sire,
    damHair: parents.dam,
    relatedness: {
      sireInbreeding: pedigreeInbreeding(graph, horse.sireId),
      damInbreeding: pedigreeInbreeding(graph, horse.damId),
    },
  });
  if (late.status !== 'current') {
    summary.stillAwaitingParents++;
    listId(summary.stillAwaitingParentIds, horse.id);
    return hair;
  }
  summary.lateInherited++;
  return late;
}

/** Plan one horse: the record to write, or null when nothing changes. */
async function planHorse(client, horse, seed, summary) {
  const read = readAppearanceTendencyRecord(parsed(horse.tendenciesText));
  if (read.state === 'unreadable') {
    summary.unreadableKept++;
    listId(summary.unreadableIds, horse.id);
    return null;
  }
  if (read.state !== 'current') {
    summary.notCurrent++;
    return null;
  }
  if (read.ignoredHair) {
    // Never overwrite a block this code cannot read (it may be a newer model's).
    summary.unreadableHairKept++;
    listId(summary.unreadableHairIds, horse.id);
    return null;
  }
  // Written back from the record exactly as stored, so blocks the reader
  // ignored (pigment, ordinary white; they may be a newer model's) are kept.
  const record = parsed(horse.tendenciesText);
  if (!Object.hasOwn(read.record, 'hair')) {
    const hair = buildLegacySeedHairBlock({
      horseId: seededHorseId(seed, horse.id),
      hairPriorScores: horse.hairPriors ?? undefined,
    });
    if (hair.status === 'current') {
      summary.seeded++;
    } else {
      summary.quarantined++;
      listId(summary.quarantinedIds, horse.id);
    }
    return withHairBlock(record, hair);
  }
  let hair = record.hair;
  if (awaitsParentHair(hair)) {
    hair = await finishWaitingFoal(client, horse, hair, seed, summary);
  }
  if (hair.status === 'quarantined' && !hasProblemEntry(record)) {
    summary.problemEntryAdded++;
    return withHairBlock(record, hair);
  }
  if (hair !== record.hair) {
    return withHairBlock(record, hair);
  }
  summary.alreadyHasHair++;
  return null;
}

function writeRecord(client, horse, record) {
  // jsonb is compared as its canonical text, so a record changed since the read never matches.
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb
    WHERE id = ${horse.id}
      AND "appearanceTendencies"::text = ${horse.tendenciesText}::text
      AND "breedId" IS NOT DISTINCT FROM ${horse.breedId}::int
      AND (SELECT (b."breedGeneticProfile" -> 'hairPriorScores')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.hairPriorsText}::text
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  return Array.isArray(horseIds)
    ? client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h."appearanceTendencies"::text AS "tendenciesText",
               b."breedGeneticProfile" -> 'hairPriorScores' AS "hairPriors",
               (b."breedGeneticProfile" -> 'hairPriorScores')::text AS "hairPriorsText"
        FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
        WHERE h.id > ${afterId} AND h.id = ANY(${horseIds}::int[])
        ORDER BY h.id LIMIT ${batchSize}
      `
    : client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h."appearanceTendencies"::text AS "tendenciesText",
               b."breedGeneticProfile" -> 'hairPriorScores' AS "hairPriors",
               (b."breedGeneticProfile" -> 'hairPriorScores')::text AS "hairPriorsText"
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
export async function backfillAppearanceHair({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
} = {}) {
  requireSeed(seed, 'backfillAppearanceHair');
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
        const changed = await client.$transaction(tx => writeRecord(tx, horse, record));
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
    const summary = await backfillAppearanceHair({ seed, apply });
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`backfill-appearance-hair failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

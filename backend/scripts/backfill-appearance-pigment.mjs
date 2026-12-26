/**
 * backfill-appearance-pigment.mjs
 *
 * Genetics Equoria-8xxnf.9: adds the quantitative pigment block to hidden
 * appearance-tendency records written before it existed. Run it after
 * backfill-appearance-tendencies.mjs (a horse needs a current tendency record
 * first). Dark: nothing in the game reads the block before the cutover.
 *
 *   - A current record without a block is an existing horse: a starting horse
 *     for the pigment model (no replay of past generations). Its block is
 *     seeded from its own labels (backend/modules/horses/services/
 *     appearancePigmentRecord.mjs, buildLegacySeedPigmentBlock): a shade name
 *     bounds only the axis it states (`legacyInferred`); the phenotype shade
 *     is the only shade (Q-3C; Equoria-u7xr5.3 retired the standalone
 *     column), and the phenotype is never rewritten.
 *   - A foal whose block waits for its parents' blocks is finished once both
 *     have current ones (buildLateInheritedPigmentBlock, relatedness from the
 *     pedigree). A parent still without one leaves it waiting.
 *   - The four slice 4 tendencies are copied exactly, and so is everything
 *     else stored in the record (the ordinary-white and development blocks
 *     of Equoria-8xxnf.13 included, even ones this code cannot read).
 *     Quarantined, missing and unreadable records are left alone (unreadable
 *     ones are reported).
 *
 *   - A record whose stored pigment block this code cannot read (malformed,
 *     or from another pigment model version) keeps its four tendencies
 *     readable; the block is reported and never replaced.
 *
 *   - Dry run by default; `--apply` writes, and only together with
 *     `--confirm-database=<name>` naming the database it would write to. The
 *     script prints that database's host and name (never credentials) and
 *     refuses without a matching confirmation.
 *   - Deterministic: draws are seeded from the seed and the horse id, so the
 *     dry run and the apply compute the same blocks.
 *   - `--seed=<text>` is required, at least 32 characters: this code is public
 *     and a draw follows from the horse's number, so the seed keeps it secret.
 *     Use the SAME long random text for every appearance script on one database.
 *     Keep it in the vault, never on a bead. This script never prints it.
 *   - Each write is one id-scoped UPDATE guarded by the record, phenotype,
 *     breed and breed rabicano prevalence it read, so a
 *     horse changed since it was read is skipped.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env, which is
 * the live game database: do NOT run --apply there or on production without
 * the owner's go-ahead):
 *   node backend/scripts/backfill-appearance-pigment.mjs --seed=<text>          # dry run
 *   node backend/scripts/backfill-appearance-pigment.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials, the seed or a value.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/index.mjs';
import {
  awaitsParentPigment,
  buildLateInheritedPigmentBlock,
  buildLegacySeedPigmentBlock,
  legacyPigmentEvidence,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import { pedigreeInbreeding } from '../modules/horses/services/appearancePigmentModel.mjs';
import { fetchPedigreeGraph } from '../modules/horses/services/pedigreeWalker.mjs';

const listedIdLimit = 50;
const pedigreeGenerations = 6;

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    notCurrent: 0,
    unreadableKept: 0,
    unreadablePigmentKept: 0,
    alreadyHasPigment: 0,
    seeded: 0,
    quarantined: 0,
    labelSources: { colorName: 0, phenotypeShade: 0, none: 0 },
    awaitingParents: 0,
    lateInherited: 0,
    stillAwaitingParents: 0,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    quarantinedIds: [],
    stillAwaitingParentIds: [],
    unreadableIds: [],
    unreadablePigmentIds: [],
    failedIds: [],
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

const parsed = text => (text === null || text === undefined ? null : JSON.parse(text));

/** The parents' current pigment blocks (read now: a parent may have been written earlier in this run). */
async function parentPigments(client, horse) {
  const parentIds = [horse.sireId, horse.damId].filter(Number.isInteger);
  const rows = parentIds.length
    ? await client.$queryRaw`
        SELECT id, "appearanceTendencies"::text AS "tendenciesText"
        FROM horses WHERE id = ANY(${parentIds}::int[])
      `
    : [];
  const pigmentOf = id => {
    const row = rows.find(candidate => candidate.id === id);
    const read = readAppearanceTendencyRecord(parsed(row?.tendenciesText));
    return read.state === 'current' ? (read.record.pigment ?? null) : null;
  };
  return { sire: pigmentOf(horse.sireId), dam: pigmentOf(horse.damId) };
}

async function planWaitingFoal(client, horse, record, seed, summary) {
  summary.awaitingParents++;
  const parents = await parentPigments(client, horse);
  const graph = await fetchPedigreeGraph(
    [horse.sireId, horse.damId].filter(Number.isInteger),
    pedigreeGenerations,
    {},
    client,
  );
  const pigment = buildLateInheritedPigmentBlock({
    horseId: seededHorseId(seed, horse.id),
    sirePigment: parents.sire,
    damPigment: parents.dam,
    relatedness: {
      sireInbreeding: pedigreeInbreeding(graph, horse.sireId),
      damInbreeding: pedigreeInbreeding(graph, horse.damId),
    },
  });
  if (pigment.status !== 'current') {
    summary.stillAwaitingParents++;
    listId(summary.stillAwaitingParentIds, horse.id);
    return null;
  }
  summary.lateInherited++;
  return { ...record, pigment };
}

/** Plan one horse: the record to write, or null. */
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
  if (read.ignoredPigment) {
    // Never overwrite a block this code cannot read (it may be a newer model's).
    summary.unreadablePigmentKept++;
    listId(summary.unreadablePigmentIds, horse.id);
    return null;
  }
  // Written back from the record exactly as stored: ordinary-white and
  // development blocks the reader ignored (Equoria-8xxnf.13; they may be a
  // newer model's) are kept, never dropped.
  const record = parsed(horse.tendenciesText);
  if (Object.hasOwn(read.record, 'pigment')) {
    if (awaitsParentPigment(read.record.pigment)) {
      return planWaitingFoal(client, horse, record, seed, summary);
    }
    summary.alreadyHasPigment++;
    return null;
  }
  const phenotype = parsed(horse.phenotypeText);
  const pigment = buildLegacySeedPigmentBlock({
    horseId: seededHorseId(seed, horse.id),
    phenotype,
    rabicanoPrevalence: parsed(horse.rabicanoText) ?? undefined,
  });
  if (pigment.status === 'current') {
    summary.seeded++;
    summary.labelSources[legacyPigmentEvidence({ phenotype }).labelSource]++;
  } else {
    summary.quarantined++;
    listId(summary.quarantinedIds, horse.id);
  }
  return { ...record, pigment };
}

function writeRecord(client, horse, record) {
  // jsonb is compared as its canonical text, so a record changed since the read never matches.
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb
    WHERE id = ${horse.id}
      AND "appearanceTendencies"::text = ${horse.tendenciesText}::text
      AND phenotype::text IS NOT DISTINCT FROM ${horse.phenotypeText}::text
      AND "breedId" IS NOT DISTINCT FROM ${horse.breedId}::int
      AND (SELECT (b."breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.rabicanoText}::text
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  return Array.isArray(horseIds)
    ? client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h.phenotype::text AS "phenotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               (b."breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano')::text AS "rabicanoText"
        FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
        WHERE h.id > ${afterId} AND h.id = ANY(${horseIds}::int[])
        ORDER BY h.id LIMIT ${batchSize}
      `
    : client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h.phenotype::text AS "phenotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               (b."breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano')::text AS "rabicanoText"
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
export async function backfillAppearancePigment({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
}) {
  requireSeed(seed, 'backfillAppearancePigment');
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

/**
 * The database a connection string points at: host (with port) and database
 * name only, never the user or password. Null when it cannot be read.
 *
 * @param {unknown} databaseUrl
 * @returns {{ host: string, database: string }|null}
 */
export function databaseTarget(databaseUrl) {
  if (typeof databaseUrl !== 'string' || databaseUrl.length === 0) {
    return null;
  }
  try {
    const url = new URL(databaseUrl);
    const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
    return url.host && database ? { host: url.host, database } : null;
  } catch {
    return null;
  }
}

/**
 * The --apply guard: a write run must name its target database with
 * `--confirm-database=<name>`. Dry runs always pass. The message names the
 * target's host and database, never credentials.
 *
 * @param {{ argv: string[], databaseUrl: unknown }} input
 * @returns {{ apply: boolean, ok: boolean, message: string }}
 */
export function applyConfirmation({ argv, databaseUrl }) {
  const apply = argv.includes('--apply');
  if (!apply) {
    return { apply, ok: true, message: 'Dry run: nothing is written.' };
  }
  const target = databaseTarget(databaseUrl);
  if (target === null) {
    return {
      apply,
      ok: false,
      message: 'Refusing --apply: the target database cannot be read from DATABASE_URL.',
    };
  }
  const named = argv
    .find(arg => arg.startsWith('--confirm-database='))
    ?.slice('--confirm-database='.length);
  const where = `database "${target.database}" on host ${target.host}`;
  if (named !== target.database) {
    return {
      apply,
      ok: false,
      message:
        `Refusing --apply: it would write to ${where}. If that is intended (and, for the game or ` +
        `production database, the owner has said go ahead), run again with --confirm-database=${target.database}.`,
    };
  }
  return { apply, ok: true, message: `--apply confirmed: writing to ${where}.` };
}

/** The text after `--seed=`, or null when it is missing or blank. */
export function seedFrom(argv) {
  const seed = argv.find(arg => arg.startsWith('--seed='))?.slice('--seed='.length);
  return seed?.trim() ? seed : null;
}

/** The fewest characters a seed may have, not counting spaces around it. */
const minimumSeedLength = 32;
const seedTooShort = `the seed needs at least ${minimumSeedLength} characters`;
const isTooShort = seed => seed.trim().length < minimumSeedLength;

/** Throws unless `seed` is a text of at least `minimumSeedLength` characters. */
export function requireSeed(seed, caller) {
  if (typeof seed !== 'string' || seed.trim() === '') {
    throw new TypeError(`${caller}: a seed is required`);
  }
  if (isTooShort(seed)) {
    throw new TypeError(`${caller}: ${seedTooShort}`);
  }
}

/** What a draw is made from in place of the public horse number alone. */
export const seededHorseId = (seed, horseId) => `${seed}:${horseId}`;

/**
 * The guard of every appearance script that draws: a seed for any run, then
 * applyConfirmation for a write. The message never holds the seed.
 *
 * @param {{ argv: string[], databaseUrl: unknown }} input
 * @returns {{ apply: boolean, ok: boolean, seed: string|null, message: string }}
 */
export function seededRunConfirmation({ argv, databaseUrl }) {
  const seed = seedFrom(argv);
  const confirmation = applyConfirmation({ argv, databaseUrl });
  if (seed === null) {
    return {
      ...confirmation,
      ok: false,
      seed,
      message:
        'Refusing to run without --seed=<text>: use the same secret text for every run on this database.',
    };
  }
  if (isTooShort(seed)) {
    return { ...confirmation, ok: false, seed: null, message: `Refusing to run: ${seedTooShort}.` };
  }
  return { ...confirmation, seed };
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
    const summary = await backfillAppearancePigment({ seed, apply });
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`backfill-appearance-pigment failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

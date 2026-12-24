/**
 * draw-existing-horse-curls.mjs
 *
 * Genetics Equoria-aferp piece 3 (owner ruling Q-DESK-1013): gives the horses
 * that existed before the curl genes theirs, once, at the genetics switch-over.
 * Until then nothing in the game reads the result. Run by the orchestrator
 * after every script that fills or rebuilds the hidden genome, and once more
 * straight after the deploy for horses born in between. NEVER again after that:
 * a later run would change a coat a player has already seen. The bead that
 * removes the one-time scripts deletes this one too.
 *
 *   - Which horses: every horse of the breed, and all their descendants.
 *   - Both parents known: one gamete from each under the normal inheritance
 *     map. A parent outside that group has no curl genes. Parents come before
 *     foals whatever their ids.
 *   - One or no parent known: drawn as a new founder of its own breed, so a
 *     horse of another breed gets none.
 *   - A genome-native horse already has its genes: kept, and its foals read them.
 *   - Listed and left alone: a horse whose hidden genome is not current, a
 *     horse in a parent loop, a foal of a parent this run could not settle, and
 *     a horse whose stored genes differ from the ones it would be drawn.
 *   - If ANY horse differs, a real run writes nothing at all: that is what a
 *     wrong seed looks like, and a horse drawn without curls cannot be told
 *     from one not drawn yet.
 *   - Only chromosome 11 of the hidden record changes. Each write is one
 *     id-scoped UPDATE in a transaction, guarded by the record, breed and
 *     parents it read, so a horse changed since then is skipped and listed.
 *
 * The seed: this code is public and the draw follows from the horse's number,
 * so `--seed=<text>` makes it secret. Use a long random text, and the SAME one
 * for every run on one database, rehearsal included. Keep it in the vault,
 * never on a bead. This script never prints it.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env, which is
 * the live game database: only the orchestrator runs --apply there):
 *   node backend/scripts/draw-existing-horse-curls.mjs --seed=<text>          # dry run
 *   node backend/scripts/draw-existing-horse-curls.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials, the seed or a gene. Exits with 1 when a write failed
 * or a horse is listed.
 */

import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { inheritedCall } from '../modules/horses/services/appearanceGenome.mjs';
import { readAppearanceGenomeRecord } from '../modules/horses/services/appearanceGenomeRecord.mjs';
import { founderCurlChromosome } from '../modules/horses/services/appearanceFounderGeneration.mjs';
import { seededHairRandom } from '../modules/horses/services/appearanceHairModel.mjs';
import {
  parentChromosomeCopies,
  produceGameteCopy,
} from '../modules/horses/services/appearanceMeiosis.mjs';
import { linkageModes } from '../modules/horses/services/appearanceRecombinationMap.mjs';
import { applyConfirmation } from './backfill-appearance-pigment.mjs';

const curlyBreedName = 'American Bashkir Curly';
/** The chromosome of both curl genes; it holds no other appearance gene. */
const curlChromosomeId = 'ECA11';
const mode = linkageModes.phasedMap;
const problemLists = [
  'notCurrentIds',
  'cycleIds',
  'parentUnresolvedIds',
  'differentIds',
  'changedDuringRunIds',
];

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    stoppedBeforeWriting: false,
    scanned: 0,
    nativeKept: 0,
    founders: 0,
    foals: 0,
    noneDrawn: 0,
    alreadyDrawn: 0,
    toWrite: 0,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    failedIds: [],
    notCurrentIds: [],
    cycleIds: [],
    parentUnresolvedIds: [],
    differentIds: [],
    changedDuringRunIds: [],
  };
}

/** True when a write failed or a horse was listed: the command exits with 1. */
export function needsAttention(summary) {
  return summary.failed > 0 || problemLists.some(list => summary[list].length > 0);
}

/** The text after `--seed=`, or null when it is missing or blank. */
export function seedFrom(argv) {
  const seed = argv.find(arg => arg.startsWith('--seed='))?.slice('--seed='.length);
  return seed?.trim() ? seed : null;
}

/** Every horse of the breed and all their descendants (UNION ends a parent loop). */
function readHerd(client, horseIds) {
  const everyHorse = !Array.isArray(horseIds);
  return client.$queryRaw`
    WITH RECURSIVE herd(id) AS (
      SELECT h.id FROM horses h JOIN breeds b ON b.id = h."breedId"
      WHERE b.name = ${curlyBreedName}
      UNION
      SELECT foal.id FROM horses foal
      JOIN herd ON foal."sireId" = herd.id OR foal."damId" = herd.id
    )
    SELECT h.id, h.sex, h."breedId", h."sireId", h."damId", h."colorGenotype",
           h."appearanceGenome"::text AS "genomeText", b.name AS "breedName"
    FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
    WHERE h.id IN (SELECT id FROM herd)
      AND (${everyHorse}::boolean OR h.id = ANY(${everyHorse ? [] : horseIds}::int[]))
    ORDER BY h.id
  `;
}

const knownParentIds = horse => [horse.sireId, horse.damId].filter(Number.isInteger);

/** Parents before foals; horses that are their own ancestor are left out and returned apart. */
function parentsFirst(horses) {
  const waiting = new Map(horses.map(horse => [horse.id, horse]));
  const ordered = [];
  const takeReady = () => {
    let taken;
    do {
      taken = [...waiting.values()].filter(
        horse => !knownParentIds(horse).some(id => waiting.has(id)),
      );
      taken.forEach(horse => waiting.delete(horse.id));
      ordered.push(...taken);
    } while (taken.length > 0);
  };
  takeReady();
  // Whatever still waits is in a parent loop or descends from one.
  const isOwnAncestor = ({ id }) => {
    const seen = new Set();
    const open = [id];
    while (open.length > 0) {
      for (const parentId of knownParentIds(waiting.get(open.pop()))) {
        if (parentId === id) {
          return true;
        }
        if (waiting.has(parentId) && !seen.has(parentId)) {
          seen.add(parentId);
          open.push(parentId);
        }
      }
    }
    return false;
  };
  const looped = [...waiting.values()].filter(isOwnAncestor);
  looped.forEach(horse => waiting.delete(horse.id));
  takeReady();
  return { ordered, looped };
}

/** The horse's hidden record, or null when it is not current. */
function currentRecord({ genomeText, colorGenotype, sex }) {
  const read = readAppearanceGenomeRecord(JSON.parse(genomeText), { colorGenotype, sex });
  return read.state === 'current' ? read.record : null;
}

const genomeWithCurls = (genome, curls) => ({
  ...genome,
  chromosomes: { ...genome.chromosomes, [curlChromosomeId]: curls },
});

/**
 * A parent's genome after this run, or null when it could not be settled. A
 * real run reads it from the database, a dry run from the plan so far.
 */
async function parentGenome(client, parentId, settled, apply) {
  if (!settled.has(parentId)) {
    // Outside the breed and its descendants: no curl genes.
    return { chromosomes: {} };
  }
  if (!apply || settled.get(parentId) === null) {
    return settled.get(parentId);
  }
  const [row] = await client.$queryRaw`
    SELECT sex, "colorGenotype", "appearanceGenome"::text AS "genomeText"
    FROM horses WHERE id = ${parentId}
  `;
  return (row && currentRecord(row)?.genome) ?? null;
}

/** A foal's chromosome 11 (null when it has no curl gene), or undefined when a parent is not settled. */
async function inheritedCurls(client, horse, { seed, settled, apply }) {
  const gametes = [];
  const random = seededHairRandom(`${seed}:${horse.id}`, 'inheritedCurls');
  for (const [copyId, parentId] of [
    ['sire', horse.sireId],
    ['dam', horse.damId],
  ]) {
    const genome = await parentGenome(client, parentId, settled, apply);
    const parent = genome && parentChromosomeCopies(genome, curlChromosomeId);
    if (parent?.status !== 'ready') {
      return undefined;
    }
    const calls = produceGameteCopy(parent.copies, curlChromosomeId, random, { mode });
    gametes.push({ copyId, phasedVariants: calls.map(inheritedCall) });
  }
  return gametes.some(copy => copy.phasedVariants.length > 0)
    ? { copies: gametes, unphasedCalls: [], phaseResolution: 'RESOLVED' }
    : null;
}

function writeCurls(client, horse, curls) {
  // jsonb is compared as its canonical text, so a record changed since the read never matches.
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceGenome" =
      jsonb_set("appearanceGenome", ARRAY['genome', 'chromosomes', ${curlChromosomeId}], ${JSON.stringify(curls)}::jsonb)
    WHERE id = ${horse.id}
      AND "appearanceGenome"::text = ${horse.genomeText}::text
      AND "breedId" IS NOT DISTINCT FROM ${horse.breedId}::int
      AND "sireId" IS NOT DISTINCT FROM ${horse.sireId}::int
      AND "damId" IS NOT DISTINCT FROM ${horse.damId}::int
  `;
}

/** Write one horse's genes; false when nothing was written (counted and reported). */
async function applyWrite(client, horse, curls, summary, log) {
  try {
    const changed = await client.$transaction(tx => writeCurls(tx, horse, curls));
    if (changed === 0) {
      summary.changedDuringRun++;
      summary.changedDuringRunIds.push(horse.id);
      return false;
    }
    summary.written++;
    return true;
  } catch (error) {
    summary.failed++;
    summary.failedIds.push(horse.id);
    log(`horse ${horse.id}: write failed (${error.code ?? error.name})`);
    return false;
  }
}

/** Settle one horse. Returns its genome after this run, or null when it could not be settled. */
async function settleHorse(client, horse, { seed, settled, apply, summary, log }) {
  const record = currentRecord(horse);
  if (record === null) {
    summary.notCurrentIds.push(horse.id);
    return null;
  }
  const { genome } = record;
  if (record.status === 'genomeNative') {
    summary.nativeKept++;
    return genome;
  }
  const isFoal = knownParentIds(horse).length === 2;
  const drawn = isFoal
    ? await inheritedCurls(client, horse, { seed, settled, apply })
    : founderCurlChromosome(
        horse.breedName,
        seededHairRandom(`${seed}:${horse.id}`, 'founderCurls'),
      );
  if (drawn === undefined) {
    summary.parentUnresolvedIds.push(horse.id);
    return null;
  }
  summary[isFoal ? 'foals' : 'founders']++;
  const stored = genome.chromosomes[curlChromosomeId] ?? null;
  if (stored !== null) {
    if (isDeepStrictEqual(stored, JSON.parse(JSON.stringify(drawn)))) {
      summary.alreadyDrawn++;
    } else {
      summary.differentIds.push(horse.id);
    }
    return genome;
  }
  if (drawn === null) {
    summary.noneDrawn++;
    return genome;
  }
  summary.toWrite++;
  if (apply && !(await applyWrite(client, horse, drawn, summary, log))) {
    return null;
  }
  return genomeWithCurls(genome, drawn);
}

async function runOnce({ client, seed, apply, horseIds, log }) {
  const summary = emptySummary(apply);
  const herd = await readHerd(client, horseIds);
  summary.scanned = herd.length;
  const { ordered, looped } = parentsFirst(herd);
  /** Horse id to its genome after this run; null when it could not be settled. */
  const settled = new Map(looped.map(horse => [horse.id, null]));
  summary.cycleIds.push(...settled.keys());
  for (const horse of ordered) {
    settled.set(horse.id, await settleHorse(client, horse, { seed, settled, apply, summary, log }));
  }
  for (const list of [...problemLists, 'failedIds']) {
    summary[list].sort((a, b) => a - b);
  }
  return summary;
}

/**
 * @param {{ seed: string, client?: object, apply?: boolean, horseIds?: number[]|null,
 *   log?: (msg: string) => void }} options - `horseIds` limits the run to those horses (tests)
 * @returns {Promise<object>} the summary
 */
export async function drawExistingHorseCurls({
  seed,
  client = prisma,
  apply = false,
  horseIds = null,
  log = console.log,
}) {
  if (typeof seed !== 'string' || seed.trim() === '') {
    throw new TypeError('drawExistingHorseCurls: a seed is required');
  }
  let summary = await runOnce({ client, seed, apply: false, horseIds, log });
  if (apply) {
    summary =
      summary.differentIds.length > 0
        ? { ...summary, mode: 'apply', stoppedBeforeWriting: true }
        : await runOnce({ client, seed, apply: true, horseIds, log });
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  const argv = process.argv.slice(2);
  const seed = seedFrom(argv);
  const confirmation = applyConfirmation({ argv, databaseUrl: process.env.DATABASE_URL });
  console.log(
    seed === null
      ? 'Refusing to run without --seed=<text>: use the same secret text for every run on this database.'
      : confirmation.message,
  );
  try {
    if (seed === null || !confirmation.ok) {
      process.exitCode = 1;
      return;
    }
    const summary = await drawExistingHorseCurls({ seed, apply: confirmation.apply });
    if (needsAttention(summary)) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`draw-existing-horse-curls failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

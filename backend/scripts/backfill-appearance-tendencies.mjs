/**
 * backfill-appearance-tendencies.mjs
 *
 * Genetics slice 4 (owner rulings q417, q418, q438, q439): fills
 * `horses."appearanceTendencies"` for horses that existed before the column.
 * Every such horse is a starting horse for the new system (no replay of past
 * generations); backend/modules/horses/services/appearanceTendencyRecord.mjs
 * (buildLegacySeedTendencyRecord) holds the seeding rule:
 *   - bayBlackDistribution: legacy A+ / A / At anchors 200 / 500 / 800, drawn
 *     inside each anchor's band; a/a or an unreadable genotype uses the breed mean.
 *   - sooty, pangare, flaxen: a true legacy flag draws from the upper part of
 *     the breed distribution, a false one from the lower part only when the
 *     coat could have shown it (flaxen only on a base chestnut), otherwise the
 *     whole breed distribution.
 *   - A horse whose breed has no valid means gets a quarantined record.
 *   - A foal quarantined at birth only because a parent had no record yet (born
 *     after slice 4 deployed, before this backfill) is finished once both
 *     parents have current records: parents' average plus the birth variation,
 *     the same rule as at birth (buildLateInheritedTendencyRecord), its black
 *     spread inside the bands its breed's Agouti pairs allow. A parent
 *     still without one leaves the foal waiting for a later run. When both
 *     parents already carry pigment blocks (Equoria-8xxnf.9), the foal's
 *     block is the one backfill-appearance-pigment.mjs would write: the same
 *     seeded stream, with the parents' inbreeding read from the pedigree.
 *
 *   - Dry run by default: reads everything, writes nothing, prints the summary.
 *     `--apply` writes, and only together with `--confirm-database=<name>`
 *     naming the database it would write to (the pigment backfill's guard).
 *   - Deterministic: each draw comes from a hash of the seed, the horse id, the
 *     trait and the model version, so the dry run and the apply compute the
 *     same values.
 *   - `--seed=<text>` is required: this code is public and a draw follows from
 *     the horse's number, so the seed keeps it secret. Use the SAME long random
 *     text for every appearance script on one database. Keep it in the vault,
 *     never on a bead. This script never prints it.
 *   - Writes only `appearanceTendencies`, and only where it is empty (SQL NULL
 *     or JSON null) or is a foal record waiting for its parents. Tendencies are
 *     fixed for life: any other stored record, even an unreadable one, is never
 *     replaced (unreadable ones are reported).
 *   - Keyset batches by id. Each write is one id-scoped UPDATE guarded by the
 *     breed, its means and Agouti pairs, the genotype and phenotype it read and by the
 *     record it read, so a horse or breed changed since it was read is skipped.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env):
 *   node backend/scripts/backfill-appearance-tendencies.mjs --seed=<text>          # dry run
 *   node backend/scripts/backfill-appearance-tendencies.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials, the seed, a genotype or a value.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  appearanceTendencyTraits,
  awaitsParentTendencies,
  buildLateInheritedTendencyRecord,
  buildLegacySeedTendencyRecord,
  legacySeedEvidence,
  readAppearanceTendencyRecord,
} from '../modules/horses/index.mjs';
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
  const evidence = { bayBlackDistribution: { 'A+': 0, A: 0, At: 0, none: 0 } };
  for (const trait of appearanceTendencyTraits.slice(1)) {
    evidence[trait] = { upper: 0, lower: 0, none: 0 };
  }
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    alreadyCurrent: 0,
    alreadyQuarantined: 0,
    awaitingParents: 0,
    lateInherited: 0,
    stillAwaitingParents: 0,
    unreadableKept: 0,
    toWrite: 0,
    seeded: 0,
    quarantined: 0,
    evidence,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    quarantinedIds: [],
    stillAwaitingParentIds: [],
    unreadableIds: [],
    failedIds: [],
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

const parsed = text => (text === null || text === undefined ? null : JSON.parse(text));

/** The parents' stored records, read now (a parent may have been written earlier in this run). */
async function readParentRecords(client, horse) {
  const ids = [horse.sireId, horse.damId].filter(Number.isInteger);
  const rows = ids.length
    ? await client.$queryRaw`
        SELECT id, "appearanceTendencies"::text AS "tendenciesText"
        FROM horses WHERE id = ANY(${ids}::int[])
      `
    : [];
  const byId = new Map(rows.map(row => [row.id, parsed(row.tendenciesText)]));
  return { sire: byId.get(horse.sireId) ?? null, dam: byId.get(horse.damId) ?? null };
}

/** A foal waiting for its parents' records: its finished record, or null while it still waits. */
async function planWaitingFoal(client, horse, seed, summary) {
  summary.awaitingParents++;
  const parents = await readParentRecords(client, horse);
  // The pigment block uses the pigment backfill's rule, so it needs the
  // parents' inbreeding for its Mendelian sampling (Equoria-8xxnf.9).
  const graph = await fetchPedigreeGraph(
    [horse.sireId, horse.damId].filter(Number.isInteger),
    pedigreeGenerations,
    {},
    client,
  );
  const record = buildLateInheritedTendencyRecord({
    horseId: seededHorseId(seed, horse.id),
    sireTendencies: parents.sire,
    damTendencies: parents.dam,
    allowedAgoutiPairs: parsed(horse.agoutiPairsText) ?? undefined,
    relatedness: {
      sireInbreeding: pedigreeInbreeding(graph, horse.sireId),
      damInbreeding: pedigreeInbreeding(graph, horse.damId),
    },
  });
  if (record.status !== 'current') {
    summary.stillAwaitingParents++;
    listId(summary.stillAwaitingParentIds, horse.id);
    return null;
  }
  summary.lateInherited++;
  return record;
}

/** Plan one horse: the record to write, or null when it already has one. */
async function planHorse(client, horse, seed, summary) {
  const stored = parsed(horse.tendenciesText);
  const { state } = readAppearanceTendencyRecord(stored);
  if (state === 'current') {
    summary.alreadyCurrent++;
    return null;
  }
  if (awaitsParentTendencies(stored)) {
    return planWaitingFoal(client, horse, seed, summary);
  }
  if (state === 'quarantined') {
    summary.alreadyQuarantined++;
    return null;
  }
  if (state === 'unreadable') {
    summary.unreadableKept++;
    listId(summary.unreadableIds, horse.id);
    return null;
  }
  summary.toWrite++;
  const colorGenotype = parsed(horse.genotypeText);
  const phenotype = parsed(horse.phenotypeText);
  const record = buildLegacySeedTendencyRecord({
    horseId: seededHorseId(seed, horse.id),
    breedMeans: horse.breedMeans,
    colorGenotype,
    phenotype,
  });
  if (record.status === 'current') {
    summary.seeded++;
    const evidence = legacySeedEvidence({ colorGenotype, phenotype });
    for (const trait of appearanceTendencyTraits) {
      summary.evidence[trait][evidence[trait]]++;
    }
  } else {
    summary.quarantined++;
    listId(summary.quarantinedIds, horse.id);
  }
  return record;
}

function writeRecord(client, horse, record) {
  // jsonb is compared as its canonical text, so SQL NULL and JSON null stay distinct.
  // The record read was either empty or a foal waiting for its parents; the
  // latter must still be exactly that record.
  const waiting = record.provenance.kind === 'inherited';
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb
    WHERE id = ${horse.id}
      AND "breedId" IS NOT DISTINCT FROM ${horse.breedId}::int
      AND (SELECT (b."breedGeneticProfile" -> 'appearanceTendencyMeans')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.breedMeansText}::text
      AND (SELECT (b."breedGeneticProfile" -> 'allowedAlleles' -> 'A_Agouti')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.agoutiPairsText}::text
      AND "colorGenotype"::text IS NOT DISTINCT FROM ${horse.genotypeText}::text
      AND phenotype::text IS NOT DISTINCT FROM ${horse.phenotypeText}::text
      AND (CASE WHEN ${waiting}::boolean
                THEN "appearanceTendencies"::text IS NOT DISTINCT FROM ${horse.tendenciesText}::text
                ELSE ("appearanceTendencies" IS NULL OR "appearanceTendencies" = 'null'::jsonb)
           END)
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  return Array.isArray(horseIds)
    ? client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h."colorGenotype"::text AS "genotypeText",
               h.phenotype::text AS "phenotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               b."breedGeneticProfile" -> 'appearanceTendencyMeans' AS "breedMeans",
               (b."breedGeneticProfile" -> 'appearanceTendencyMeans')::text AS "breedMeansText",
               (b."breedGeneticProfile" -> 'allowedAlleles' -> 'A_Agouti')::text AS "agoutiPairsText"
        FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
        WHERE h.id > ${afterId} AND h.id = ANY(${horseIds}::int[])
        ORDER BY h.id LIMIT ${batchSize}
      `
    : client.$queryRaw`
        SELECT h.id, h."breedId", h."sireId", h."damId",
               h."colorGenotype"::text AS "genotypeText",
               h.phenotype::text AS "phenotypeText",
               h."appearanceTendencies"::text AS "tendenciesText",
               b."breedGeneticProfile" -> 'appearanceTendencyMeans' AS "breedMeans",
               (b."breedGeneticProfile" -> 'appearanceTendencyMeans')::text AS "breedMeansText",
               (b."breedGeneticProfile" -> 'allowedAlleles' -> 'A_Agouti')::text AS "agoutiPairsText"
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
export async function backfillAppearanceTendencies({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
}) {
  requireSeed(seed, 'backfillAppearanceTendencies');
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
    const summary = await backfillAppearanceTendencies({ seed, apply });
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`backfill-appearance-tendencies failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

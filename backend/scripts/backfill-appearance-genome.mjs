/**
 * backfill-appearance-genome.mjs
 *
 * Genetics slice 2 (Equoria-8xxnf, owner ruling q396): fills
 * `horses."appearanceGenome"` for horses that existed before the column, from
 * each horse's `colorGenotype` and sex (backend/modules/horses/services/
 * appearanceGenomeRecord.mjs).
 *
 *   - Dry run by default: reads everything, writes nothing, prints the summary.
 *     `--apply` writes, and only together with `--confirm-database=<name>`
 *     naming the database it would write to (the pigment backfill's guard).
 *     No seed: the record follows from the horse's own genes, nothing is drawn.
 *   - Never touches `colorGenotype` or any other column. A horse whose genotype
 *     cannot be converted without loss gets a `quarantined` record (no genome,
 *     the reasons kept), and its genotype stays exactly as it was.
 *   - Idempotent: a horse whose record is already current (or quarantined for
 *     the genotype it has now) is left alone, so a second run writes nothing.
 *     A stale or unreadable record is rebuilt.
 *   - Each write is one id-scoped UPDATE guarded by the genotype, sex and
 *     record it read, so a horse changed since it was read is skipped.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env):
 *   node backend/scripts/backfill-appearance-genome.mjs            # dry run
 *   node backend/scripts/backfill-appearance-genome.mjs --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials or a genotype.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  buildAppearanceGenomeRecord,
  readAppearanceGenomeRecord,
} from '../modules/horses/index.mjs';
import { applyConfirmation } from './backfill-appearance-pigment.mjs';

const listedIdLimit = 50;

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    noGenotype: 0,
    recordWithoutGenotype: 0,
    alreadyCurrent: 0,
    alreadyQuarantined: 0,
    toWrite: { missing: 0, stale: 0, unreadable: 0 },
    converted: 0,
    quarantined: 0,
    withUnresolved: 0,
    withReconciliations: 0,
    written: 0,
    changedDuringRun: 0,
    failed: 0,
    quarantinedIds: [],
    failedIds: [],
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

/** Plan one horse: whether it needs a record, and which. */
function planHorse(horse, summary) {
  const { colorGenotype, sex, appearanceGenome } = horse;
  if (colorGenotype === null || colorGenotype === undefined) {
    summary.noGenotype++;
    if (appearanceGenome !== null && appearanceGenome !== undefined) {
      summary.recordWithoutGenotype++;
    }
    return null;
  }
  const { state } = readAppearanceGenomeRecord(appearanceGenome, { colorGenotype, sex });
  if (state === 'current') {
    summary.alreadyCurrent++;
    return null;
  }
  if (state === 'quarantined') {
    summary.alreadyQuarantined++;
    return null;
  }
  summary.toWrite[state]++;
  const record = buildAppearanceGenomeRecord(colorGenotype, sex);
  if (record.status === 'converted') {
    summary.converted++;
  } else {
    summary.quarantined++;
    listId(summary.quarantinedIds, horse.id);
  }
  if (record.unresolved.length > 0) {
    summary.withUnresolved++;
  }
  if (record.reconciliations.length > 0) {
    summary.withReconciliations++;
  }
  return record;
}

async function writeRecord(client, horse, record) {
  const genotypeJson = JSON.stringify(horse.colorGenotype);
  const recordJson = JSON.stringify(record);
  // SQL NULL and a JSON null both read back as null, so a horse read with no
  // record is matched by either; any other stored value must be unchanged.
  if (horse.appearanceGenome === null || horse.appearanceGenome === undefined) {
    return client.$executeRaw`
      UPDATE horses
      SET "appearanceGenome" = ${recordJson}::jsonb
      WHERE id = ${horse.id}
        AND "colorGenotype" = ${genotypeJson}::jsonb
        AND sex IS NOT DISTINCT FROM ${horse.sex}
        AND ("appearanceGenome" IS NULL OR "appearanceGenome" = 'null'::jsonb)
    `;
  }
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceGenome" = ${recordJson}::jsonb
    WHERE id = ${horse.id}
      AND "colorGenotype" = ${genotypeJson}::jsonb
      AND sex IS NOT DISTINCT FROM ${horse.sex}
      AND "appearanceGenome" = ${JSON.stringify(horse.appearanceGenome)}::jsonb
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  return Array.isArray(horseIds)
    ? client.$queryRaw`
        SELECT id, sex, "colorGenotype", "appearanceGenome" FROM horses
        WHERE id > ${afterId} AND id = ANY(${horseIds}::int[])
        ORDER BY id LIMIT ${batchSize}
      `
    : client.$queryRaw`
        SELECT id, sex, "colorGenotype", "appearanceGenome" FROM horses
        WHERE id > ${afterId}
        ORDER BY id LIMIT ${batchSize}
      `;
}

/**
 * @param {{ client?: object, apply?: boolean, batchSize?: number, horseIds?: number[]|null, log?: (msg: string) => void }} [options]
 * @returns {Promise<object>} the summary
 */
export async function backfillAppearanceGenomes({
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
} = {}) {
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
      const record = planHorse(horse, summary);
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
  const { ok, apply, message } = applyConfirmation({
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
    const summary = await backfillAppearanceGenomes({ apply });
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`backfill-appearance-genome failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

/**
 * audit-appearance-genome-equivalence.mjs
 *
 * Genetics slice 3 (Equoria-8xxnf): a read-only audit that compares each
 * horse's live colour reading (`colorGenotype`) with the dark molecular reading
 * of its stored `appearanceGenome` (modules/horses/services/
 * appearanceLegacyEquivalence.mjs). It never writes: it only runs SELECTs.
 *
 * Reports:
 *   - record states: current, missing, stale, unreadable, quarantined;
 *   - per channel outcome counts (match, expectedLegacyGap, notComparable,
 *     unexpectedMismatch);
 *   - expected gaps by name, unexpected mismatches by rule, with horse ids.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env). Local or
 * test databases only:
 *   node backend/scripts/audit-appearance-genome-equivalence.mjs
 *
 * Exits 1 when any unexpected mismatch is found. Prints counts and horse ids
 * only: never a database address or a genotype.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { compareAppearanceEquivalence } from '../modules/horses/services/appearanceLegacyEquivalence.mjs';

const listedIdLimit = 50;

function emptySummary() {
  return {
    scanned: 0,
    noGenotype: 0,
    records: { current: 0, missing: 0, stale: 0, unreadable: 0, quarantined: 0 },
    otherRejections: 0,
    horsesFullyMatching: 0,
    horsesWithExpectedGaps: 0,
    horsesWithUnexpectedMismatches: 0,
    channelOutcomes: { match: 0, expectedLegacyGap: 0, notComparable: 0, unexpectedMismatch: 0 },
    notComparableReasons: {},
    expectedGaps: {},
    unexpectedMismatches: {},
    rejectedIds: { missing: [], stale: [], unreadable: [], quarantined: [], other: [] },
  };
}

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

/** Count one finding under its name, keeping the first horse ids. */
function tallyById(bucket, name, id) {
  bucket[name] ??= { horses: 0, horseIds: [] };
  if (!bucket[name].horseIds.includes(id) && bucket[name].horseIds.length < listedIdLimit) {
    bucket[name].horseIds.push(id);
  }
}

function auditHorse(horse, summary) {
  if (horse.colorGenotype === null || horse.colorGenotype === undefined) {
    summary.noGenotype++;
    return;
  }
  const result = compareAppearanceEquivalence(horse);
  if (result.status !== 'compared') {
    if (Object.hasOwn(summary.records, result.reason)) {
      summary.records[result.reason]++;
      listId(summary.rejectedIds[result.reason], horse.id);
    } else {
      summary.otherRejections++;
      listId(summary.rejectedIds.other, horse.id);
    }
    return;
  }
  summary.records.current++;
  const gapNames = new Set();
  const mismatchRules = new Set();
  for (const channel of result.channels) {
    summary.channelOutcomes[channel.outcome]++;
    if (channel.outcome === 'notComparable') {
      summary.notComparableReasons[channel.reason] =
        (summary.notComparableReasons[channel.reason] ?? 0) + 1;
    } else if (channel.outcome === 'expectedLegacyGap') {
      gapNames.add(channel.gap);
      tallyById(summary.expectedGaps, channel.gap, horse.id);
    } else if (channel.outcome === 'unexpectedMismatch') {
      mismatchRules.add(channel.rule);
      tallyById(summary.unexpectedMismatches, channel.rule, horse.id);
    }
  }
  gapNames.forEach(name => summary.expectedGaps[name].horses++);
  mismatchRules.forEach(rule => summary.unexpectedMismatches[rule].horses++);
  if (mismatchRules.size > 0) {
    summary.horsesWithUnexpectedMismatches++;
  } else if (gapNames.size > 0) {
    summary.horsesWithExpectedGaps++;
  } else {
    summary.horsesFullyMatching++;
  }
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
 * Read every horse in id order, a batch at a time, and compare. Only
 * `client.$queryRaw` is used.
 *
 * @param {{ client?: object, batchSize?: number, horseIds?: number[]|null, log?: (msg: string) => void }} [options]
 * @returns {Promise<object>} the summary
 */
export async function auditAppearanceGenomeEquivalence({
  client = prisma,
  batchSize = 200,
  horseIds = null,
  log = console.log,
} = {}) {
  const summary = emptySummary();
  let afterId = 0;
  for (;;) {
    const horses = await readBatch(client, afterId, batchSize, horseIds);
    if (horses.length === 0) {
      break;
    }
    afterId = horses[horses.length - 1].id;
    for (const horse of horses) {
      summary.scanned++;
      auditHorse(horse, summary);
    }
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  try {
    const summary = await auditAppearanceGenomeEquivalence();
    if (summary.horsesWithUnexpectedMismatches > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`audit-appearance-genome-equivalence failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

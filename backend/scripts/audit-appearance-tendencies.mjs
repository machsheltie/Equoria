/**
 * audit-appearance-tendencies.mjs
 *
 * Genetics slice 4 (owner rulings q417-q419, q438-q440): a READ-ONLY report on
 * every horse's hidden appearance-tendency record. It never writes.
 *
 *   - states: current / ignoredPigment / missing / quarantined / unreadable,
 *     with horse ids. A record whose four tendencies read but whose stored
 *     pigment block the reader ignores (invalid, or a model version this code
 *     does not know) is counted as ignoredPigment, never as current: the
 *     pigment backfill leaves it untouched and its dry run lists the same
 *     horses (Equoria-8xxnf.24). Its four values still feed the provenance,
 *     breed distribution and outlier checks below.
 *   - provenance kinds of the readable records (legacySeed, breedSeed, inherited)
 *   - per-breed distributions of the current values (count, mean, min, max)
 *   - outliers: a current value more than 300 (three birth-variation standard
 *     deviations) from its breed mean, with horse ids
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env):
 *   node backend/scripts/audit-appearance-tendencies.mjs
 *
 * Prints counts, breed names and horse ids only: never a database address or
 * a single horse's value.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  appearanceTendencyTraits,
  readAppearanceTendencyRecord,
  readBreedTendencyMeans,
} from '../modules/horses/index.mjs';

const listedIdLimit = 50;
const outlierDistance = 300;

function listId(list, id) {
  if (list.length < listedIdLimit) {
    list.push(id);
  }
}

function emptyReport() {
  return {
    scanned: 0,
    states: { current: 0, ignoredPigment: 0, missing: 0, quarantined: 0, unreadable: 0 },
    provenance: { legacySeed: 0, breedSeed: 0, inherited: 0 },
    ids: { ignoredPigment: [], missing: [], quarantined: [], unreadable: [] },
    breeds: {},
    outliers: 0,
    outlierIds: [],
  };
}

function addToBreed(report, breedName, values) {
  const name = breedName ?? '(no breed)';
  report.breeds[name] ??= { count: 0, traits: {} };
  const breed = report.breeds[name];
  breed.count++;
  for (const trait of appearanceTendencyTraits) {
    const stats = (breed.traits[trait] ??= { sum: 0, min: Infinity, max: -Infinity });
    stats.sum += values[trait];
    stats.min = Math.min(stats.min, values[trait]);
    stats.max = Math.max(stats.max, values[trait]);
  }
}

function finishBreeds(report) {
  for (const breed of Object.values(report.breeds)) {
    for (const [trait, stats] of Object.entries(breed.traits)) {
      breed.traits[trait] = {
        mean: Math.round(stats.sum / breed.count),
        min: stats.min,
        max: stats.max,
      };
    }
  }
}

function auditHorse(report, horse) {
  report.scanned++;
  const read = readAppearanceTendencyRecord(horse.appearanceTendencies);
  const ignoredPigment = read.state === 'current' && Boolean(read.ignoredPigment);
  report.states[ignoredPigment ? 'ignoredPigment' : read.state]++;
  if (ignoredPigment) {
    listId(report.ids.ignoredPigment, horse.id);
  }
  if (read.state !== 'current') {
    listId(report.ids[read.state], horse.id);
    if (read.state === 'quarantined') {
      report.provenance[read.record.provenance.kind]++;
    }
    return;
  }
  report.provenance[read.record.provenance.kind]++;
  addToBreed(report, horse.breedName, read.record.values);
  const means = readBreedTendencyMeans(horse.breedMeans).values;
  if (
    means &&
    appearanceTendencyTraits.some(
      trait => Math.abs(read.record.values[trait] - means[trait]) > outlierDistance,
    )
  ) {
    report.outliers++;
    listId(report.outlierIds, horse.id);
  }
}

/**
 * @param {{ client?: object, batchSize?: number, horseIds?: number[]|null, log?: (msg: string) => void }} [options]
 *   horseIds scopes the scan to those horses (null scans every horse).
 * @returns {Promise<object>} the report
 */
export async function auditAppearanceTendencies({
  client = prisma,
  batchSize = 500,
  horseIds = null,
  log = console.log,
} = {}) {
  const report = emptyReport();
  let afterId = 0;
  for (;;) {
    const horses = await client.$queryRaw`
      SELECT h.id, h."appearanceTendencies", b.name AS "breedName",
             b."breedGeneticProfile" -> 'appearanceTendencyMeans' AS "breedMeans"
      FROM horses h LEFT JOIN breeds b ON b.id = h."breedId"
      WHERE h.id > ${afterId}
        AND (${horseIds}::int[] IS NULL OR h.id = ANY(${horseIds}::int[]))
      ORDER BY h.id LIMIT ${batchSize}
    `;
    if (horses.length === 0) {
      break;
    }
    afterId = horses[horses.length - 1].id;
    for (const horse of horses) {
      auditHorse(report, horse);
    }
  }
  finishBreeds(report);
  log(JSON.stringify(report, null, 2));
  return report;
}

async function main() {
  try {
    await auditAppearanceTendencies();
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`audit-appearance-tendencies failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}

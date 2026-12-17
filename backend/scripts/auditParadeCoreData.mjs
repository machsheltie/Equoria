/**
 * auditParadeCoreData.mjs (Equoria-engcr)
 *
 * READ-ONLY. Reports horses whose core data the Parade scorer would refuse:
 * temperament, conformation or gaits that are null or invalid. The test for
 * "broken" is the game's own brokenCoreInputs() (the same rule
 * paradeShowScoring.mjs applies before it throws ParadeBrokenDataError), so this
 * script never invents a rule of its own.
 *
 * Prisma findMany only. No create, update, delete, upsert or raw write.
 *
 * Output: a total of horses with at least one problem, a count per problem
 * (conformation / gaits / temperament), and up to 10 example horse ids per
 * problem. No names, owners or other user data are read or printed.
 *
 * USAGE
 *   node backend/scripts/auditParadeCoreData.mjs
 *   node backend/scripts/auditParadeCoreData.mjs --json
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { brokenCoreInputs } from '../modules/competition/rules/conformationShowRules.mjs';

const problemKinds = Object.freeze(['conformation', 'gaits', 'temperament']);
const sampleLimit = 10;
const batchSize = 500;

/**
 * @param {{ client?: object, where?: object }} [options]
 *   client: a Prisma-like client (tests pass the shared one); where: an optional
 *   horse filter, used by tests to scope the audit to their own rows.
 * @returns {Promise<{
 *   horsesChecked: number,
 *   horsesWithProblems: number,
 *   byProblem: Record<'conformation'|'gaits'|'temperament', { count: number, sampleHorseIds: number[] }>
 * }>}
 */
export async function auditParadeCoreData({ client = prisma, where = {} } = {}) {
  const byProblem = Object.fromEntries(
    problemKinds.map(kind => [kind, { count: 0, sampleHorseIds: [] }]),
  );
  let horsesChecked = 0;
  let horsesWithProblems = 0;
  let cursor = null;

  for (;;) {
    const rows = await client.horse.findMany({
      where,
      select: { id: true, temperament: true, conformationScores: true, gaitScores: true },
      orderBy: { id: 'asc' },
      take: batchSize,
      ...(cursor === null ? {} : { cursor: { id: cursor }, skip: 1 }),
    });
    if (rows.length === 0) {
      break;
    }
    for (const horse of rows) {
      horsesChecked += 1;
      const broken = brokenCoreInputs(horse);
      if (broken.length > 0) {
        horsesWithProblems += 1;
      }
      for (const kind of broken) {
        const bucket = byProblem[kind];
        bucket.count += 1;
        if (bucket.sampleHorseIds.length < sampleLimit) {
          bucket.sampleHorseIds.push(horse.id);
        }
      }
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < batchSize) {
      break;
    }
  }

  return { horsesChecked, horsesWithProblems, byProblem };
}

function formatText(result) {
  const lines = [
    'Parade core data audit (read-only)',
    `horses checked: ${result.horsesChecked}`,
    `horses with broken core data: ${result.horsesWithProblems}`,
  ];
  for (const kind of problemKinds) {
    const { count, sampleHorseIds } = result.byProblem[kind];
    const samples = sampleHorseIds.length > 0 ? sampleHorseIds.join(', ') : 'none';
    lines.push(`${kind}: ${count} (example horse ids: ${samples})`);
  }
  return lines.join('\n');
}

async function main() {
  const asJson = process.argv.includes('--json');
  const result = await auditParadeCoreData();
  console.log(asJson ? JSON.stringify(result, null, 2) : formatText(result));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

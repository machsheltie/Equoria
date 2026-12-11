/**
 * backfill-conformation-show-handling.mjs (Equoria-car5d.6)
 *
 * One-off, idempotent: gives every queued Conformation Show entry that has not
 * recorded its Show Handling the approved value (owner ruling 2026-12-04,
 * Q-G6-FINAL), from its groom's live growth profile, or the neutral 17.5 when the
 * groom has none. Run it before the deploy that drops grooms.showHandlingSkill.
 * The work is in modules/competition (backfillQueuedConformationShowHandling);
 * completed, held and executing shows are never touched, and a second run
 * changes nothing.
 *
 * It is a script, not SQL inside a Prisma migration, because the value depends on
 * the horse's active traits, which only the JS trait roster decides
 * (activeTraitKeys); an SQL copy would be a second implementation of the rule.
 *
 * Usage (do NOT run against the game database without the owner's go-ahead):
 *   node backend/scripts/backfill-conformation-show-handling.mjs --dry-run   report only
 *   node backend/scripts/backfill-conformation-show-handling.mjs             write
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillQueuedConformationShowHandling } from '../modules/competition/index.mjs';

export async function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const summary = await backfillQueuedConformationShowHandling(prisma, { dryRun });
  console.log(
    `${dryRun ? '[dry run] ' : ''}Conformation Show Handling backfill: ${summary.shows} queued show(s), ` +
      `${summary.updated} entr(y/ies) ${dryRun ? 'to update' : 'updated'} (${summary.neutral} at the neutral 17.5), ` +
      `${summary.alreadyRecorded} already recorded, ${summary.noGroom} with no groom to resolve (left unchanged).`,
  );
  return summary;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

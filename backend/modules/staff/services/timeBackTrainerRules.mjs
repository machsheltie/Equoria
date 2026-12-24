/**
 * Outage time-back rules for trainer care days (Equoria-kst75, owner ruling q383; Q-DESK-594).
 * A trainer day is read from the assignment's startDate and, once the assignment has ended, its
 * updatedAt (the day it ended; see readTrainerGameDays), so both are rule-1 past-event anchors,
 * moved exactly like a groomed day. An active row's updatedAt is bookkeeping and stays put.
 * `afterCounters`: the trainer is locked before the assignment (Equoria-n92w8, timeBackRules.mjs).
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';

export const trainerCareRules = Object.freeze([
  {
    key: 'TrainerAssignment.startDate',
    table: 'trainer_assignments',
    column: 'startDate',
    afterCounters: true,
  },
  {
    key: 'TrainerAssignment.updatedAt',
    table: 'trainer_assignments',
    column: 'updatedAt',
    afterCounters: true,
    extra: () => Prisma.sql`t."isActive" = false`,
  },
]);

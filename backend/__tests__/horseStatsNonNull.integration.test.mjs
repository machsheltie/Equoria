/**
 * Horse stat columns NOT NULL (Equoria-507mt).
 *
 * Asserts the Horse stat / counter columns made non-null by migration
 * 20260530130000_507mt_horse_stats_nonnull are still enforced at the DB
 * layer.
 *
 * Old contract: 19 columns, including the retired numeric endurance and boldness. Ruling
 * CHAT-1208-TEN-STAT (ten stats; Equoria-3z7ew phase B drops both columns): the list is now the
 * 16 that remain, and the two retired columns must be absent.
 *
 * Companion bond default decision (per user): unbonded (0), not neutral (50).
 *
 * A regression that drops the NOT NULL on any listed column fails this test.
 */

import { describe, it, expect } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';

const targetColumns = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
  'totalEarnings',
  'bondScore',
  'daysGroomedInARow',
  'consecutiveDaysFoalCare',
  'horseXp',
  'availableStatPoints',
];

describe('Horse stat columns NOT NULL (Equoria-507mt)', () => {
  it('STRUCTURAL: all 16 target columns are is_nullable = NO in the live DB', async () => {
    const rows = await prisma.$queryRaw`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'horses'
        AND column_name = ANY(${targetColumns}::text[])
      ORDER BY column_name
    `;
    expect(rows).toHaveLength(targetColumns.length);
    for (const r of rows) {
      expect(r.is_nullable).toBe('NO');
    }
  });

  it('the retired endurance and boldness columns no longer exist (Equoria-3z7ew phase B)', async () => {
    const rows = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'horses'
        AND column_name IN ('endurance', 'boldness')
    `;
    expect(rows).toEqual([]);
  });
});

/**
 * Splits Hall of Fame inductees across the arch, the wall and the roll
 * (Equoria-r7nhc.3): each horse appears exactly once, in the server's order,
 * and roll years follow Eastern time even at New Year.
 */

import { describe, expect, it } from 'vitest';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import { hallYear, splitHallRecord } from '../hallRecord';

function makeInductee(
  horseId: number,
  inductedAt: string,
  overrides: Partial<HallOfFameInductee> = {}
): HallOfFameInductee {
  return {
    horseId,
    horseName: `Horse ${horseId}`,
    breedName: 'Friesian',
    ownerName: 'stacey',
    imageUrl: null,
    inductedAt,
    ...overrides,
  };
}

/** Generate `count` server-ordered inductees (newest first, id desc on ties). */
function makeList(count: number): HallOfFameInductee[] {
  const startMs = Date.parse('2026-12-20T18:00:00.000Z');
  const weekMs = 7 * 86_400_000;
  return Array.from({ length: count }, (_, i) => {
    const id = count - i;
    return makeInductee(id, new Date(startMs - i * weekMs).toISOString());
  });
}

function flattenedIds(record: ReturnType<typeof splitHallRecord>): number[] {
  return [
    ...(record.newest ? [record.newest.horseId] : []),
    ...record.wall.map((h) => h.horseId),
    ...record.roll.flatMap((group) => group.horses.map((h) => h.horseId)),
  ];
}

describe('splitHallRecord', () => {
  it.each([
    { count: 0, hasNewest: false, wallCount: 0, rollCount: 0 },
    { count: 1, hasNewest: true, wallCount: 0, rollCount: 0 },
    { count: 2, hasNewest: true, wallCount: 1, rollCount: 0 },
    { count: 9, hasNewest: true, wallCount: 8, rollCount: 0 },
    { count: 10, hasNewest: true, wallCount: 8, rollCount: 1 },
    { count: 120, hasNewest: true, wallCount: 8, rollCount: 111 },
  ])(
    'places each of $count horses exactly once across arch, wall and roll',
    ({ count, hasNewest, wallCount, rollCount }) => {
      const input = makeList(count);
      const record = splitHallRecord(input);

      expect(record.newest !== null).toBe(hasNewest);
      expect(record.wall).toHaveLength(wallCount);
      const allRoll = record.roll.flatMap((g) => g.horses);
      expect(allRoll).toHaveLength(rollCount);

      const outIds = flattenedIds(record);
      expect(outIds).toHaveLength(count);
      expect(new Set(outIds).size).toBe(count);
      expect(outIds).toEqual(input.map((h) => h.horseId));
    }
  );

  it('keeps the server order without re-sorting', () => {
    const input = [
      makeInductee(50, '2026-06-01T12:00:00.000Z'),
      // Intentionally out of timestamp order and ascending id to prove no sort runs.
      makeInductee(10, '2026-05-01T12:00:00.000Z'),
      makeInductee(20, '2026-05-01T12:00:00.000Z'),
      makeInductee(30, '2026-05-10T12:00:00.000Z'),
      makeInductee(4, '2026-04-01T12:00:00.000Z'),
      makeInductee(5, '2026-04-01T12:00:00.000Z'),
      makeInductee(6, '2026-04-01T12:00:00.000Z'),
      makeInductee(7, '2026-04-01T12:00:00.000Z'),
      makeInductee(8, '2026-04-01T12:00:00.000Z'),
      // Roll horses: non-chronological id order and identical timestamps.
      makeInductee(101, '2025-10-01T12:00:00.000Z'),
      makeInductee(105, '2025-10-01T12:00:00.000Z'),
      makeInductee(102, '2025-10-02T12:00:00.000Z'),
    ];

    const record = splitHallRecord(input);
    expect(flattenedIds(record)).toEqual(input.map((h) => h.horseId));
  });

  it('groups roll years by Eastern time across New Year (23:59 vs 00:00 EST)', () => {
    // EST is UTC-5 on January 1.
    expect(hallYear('2026-01-01T04:59:59.999Z')).toBe('2025');
    expect(hallYear('2026-01-01T05:00:00.000Z')).toBe('2026');

    const input = [
      ...makeList(9),
      makeInductee(202, '2026-01-01T05:00:00.000Z'), // 00:00 EST Jan 1, 2026
      makeInductee(201, '2026-01-01T04:59:00.000Z'), // 23:59 EST Dec 31, 2025
    ];

    const record = splitHallRecord(input);
    expect(record.roll.map((g) => g.year)).toEqual(['2026', '2025']);
    expect(record.roll[0].horses.map((h) => h.horseId)).toEqual([202]);
    expect(record.roll[1].horses.map((h) => h.horseId)).toEqual([201]);
  });
});

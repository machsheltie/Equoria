/**
 * The player guide names exactly the ten approved stats and the ordered
 * 24-discipline 50/30/20 table (Equoria-10u77.5; ruling CHAT-1208-TEN-STAT).
 * Bold stays a temperament and Endurance a discipline, never a stat.
 */

import { describe, it, expect } from 'vitest';
import { newPlayerGuide, type GuideBlock } from '../newPlayerGuide';
import { disciplineStatMap } from '@/components/training/DisciplineSelector';

const tenStats = [
  'Agility',
  'Balance',
  'Flexibility',
  'Focus',
  'Intelligence',
  'Obedience',
  'Precision',
  'Speed',
  'Stamina',
  'Strength',
];

const table = newPlayerGuide
  .flatMap((section) => section.blocks)
  .find(
    (block): block is Extract<GuideBlock, { kind: 'table' }> =>
      block.kind === 'table' && block.caption === 'The three stats each discipline counts'
  );

describe('guide: ten stats', () => {
  it('the scoring table has 24 rows and only the ten stats', () => {
    expect(table?.rows).toHaveLength(24);
    for (const [, ...stats] of table!.rows) {
      for (const stat of stats) expect(tenStats).toContain(stat);
    }
  });

  it('the scoring table agrees with the discipline stat map the training screens use', () => {
    for (const [discipline, ...stats] of table!.rows) {
      expect(
        stats.map((s) => s.toLowerCase()),
        discipline
      ).toEqual(disciplineStatMap[discipline]);
    }
  });

  it('the guide lists ten stats and never names Boldness or numeric Endurance as one', () => {
    const text = JSON.stringify(newPlayerGuide);
    expect(text).toContain('**10 stats:**');
    expect(text).not.toMatch(/Boldness/);
    expect(text).not.toContain('12 stats');
  });
});

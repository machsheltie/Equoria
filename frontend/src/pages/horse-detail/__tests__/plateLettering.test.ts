/** The name on the painted brass plate always fits the plate (Equoria-jta8l). */
import { describe, expect, it } from 'vitest';
import { horseNameMaxLength } from '@/lib/horseNamePolicy';
import {
  fitPlateName,
  plateHeight,
  plateLineHeight,
  plateWidth,
  widthInEm,
} from '../plateLettering';

const names = [
  'Thunder',
  'Io',
  'Midnight Ledger',
  'Moonflower of the Quiet Silver River Bay',
  'W'.repeat(horseNameMaxLength),
  'Wwwwwwwwww Mmmmmmmmmm Wwwwwwwwww Mmmmmmm',
  '月光の馬'.repeat(10),
];

describe('fitPlateName', () => {
  it.each(names)('keeps every letter of "%s" and stays inside the plate', (name) => {
    const { lines, size } = fitPlateName(name);
    expect(lines.join(' ')).toBe(name);
    expect(size).toBeGreaterThan(0);
    for (const line of lines) expect(widthInEm(line) * size).toBeLessThanOrEqual(plateWidth + 1e-9);
    expect(lines.length * plateLineHeight * size).toBeLessThanOrEqual(plateHeight + 1e-9);
  });

  it('letters a short name on one line and a long one smaller, on several', () => {
    expect(fitPlateName('Thunder').lines).toEqual(['Thunder']);
    expect(fitPlateName('Midnight Ledger').lines).toEqual(['Midnight', 'Ledger']);
    const long = fitPlateName('Moonflower of the Quiet Silver River Bay');
    expect(long.lines.length).toBeGreaterThan(1);
    expect(long.size).toBeLessThan(fitPlateName('Thunder').size);
  });

  it('drops spaces that would push the lettering off the middle', () => {
    expect(fitPlateName('  Star   Song ').lines.join(' ')).toBe('Star Song');
  });
});

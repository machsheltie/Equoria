import { describe, expect, it } from 'vitest';
import { colorWithShade } from './coatColor';

describe('colorWithShade (Q-DESK-814: shade first, one color name)', () => {
  it.each([
    ['Red Roan', 'light', 'Light Red Roan'],
    ['Grulla', 'dark', 'Dark Grulla'],
    ['Grulla', 'mouse', 'Mouse Grulla'],
    ['Bay', 'dark', 'Dark Bay'],
    ['Smoky Black', 'standard', 'Smoky Black'],
    ['Standard Smoky Black', 'standard', 'Smoky Black'],
    ['Standard Seal Brown', 'standard', 'Seal Brown'],
    ['Dark Seal Brown', 'dark', 'Dark Seal Brown'],
    ['Bay', null, 'Bay'],
    ['Bay', '', 'Bay'],
  ])('%s + %s reads %s', (color, shade, expected) => {
    expect(colorWithShade(color, shade)).toBe(expected);
  });

  it('says "not recorded" when the color is unknown', () => {
    expect(colorWithShade(null, 'dark')).toBe('not recorded');
    expect(colorWithShade(undefined, null)).toBe('not recorded');
  });
});

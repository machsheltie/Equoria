import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
    // Q-DESK-1080 and Q-DESK-1105 B. Old contract: the first shade read "Roan Wash Varnish Roan".
    ['Varnish Roan', 'standard', 'Varnish Roan'],
    ['Varnish Roan', 'light', 'Light Varnish Roan'],
    ['Varnish Roan', 'dark', 'Dark Varnish Roan'],
    ['Bay', null, 'Bay'],
    ['Bay', '', 'Bay'],
  ])('%s + %s reads %s', (color, shade, expected) => {
    expect(colorWithShade(color, shade)).toBe(expected);
  });

  it('says "not recorded" when the color is unknown', () => {
    expect(colorWithShade(null, 'dark')).toBe('not recorded');
    expect(colorWithShade(undefined, null)).toBe('not recorded');
  });

  // Owner ruling Q-DESK-1088 A (Equoria-mxjkz): a white pattern that shows comes last.
  it.each([
    ['Chestnut', null, 'Sabino', 'Chestnut Sabino'],
    ['Chestnut', 'standard', 'Sabino', 'Chestnut Sabino'],
    ['Standard Bay', 'standard', 'Tobiano', 'Bay Tobiano'],
    ['Mahogany Bay', 'dark', 'Tovero', 'Dark Mahogany Bay Tovero'],
    ['Red Roan', 'light', 'Sabino Splash', 'Light Red Roan Sabino Splash'],
    ['Blanket', 'light blanket', 'Frame Overo', 'Light Blanket Frame Overo'],
    ['Bay', 'dark', null, 'Dark Bay'],
    ['Bay', 'dark', undefined, 'Dark Bay'],
    ['Bay', 'dark', ' ', 'Dark Bay'],
    [null, 'dark', 'Sabino', 'not recorded'],
  ])('%s + %s with %s reads %s', (color, shade, whitePattern, expected) => {
    expect(colorWithShade(color, shade, whitePattern)).toBe(expected);
  });

  it.each([
    ['Light Snowflake Leopard', 'light snowflake', 'Light Snowflake Leopard'],
    ['Moderate Snowflake Leopard', 'moderate snowflake', 'Moderate Snowflake Leopard'],
    ['Heavy Snowflake Leopard', 'heavy snowflake', 'Heavy Snowflake Leopard'],
    ['Light Frost Roan Varnish', 'light frost', 'Light Frost Roan Varnish'],
    ['Moderate Frost Roan Varnish', 'moderate frost', 'Moderate Frost Roan Varnish'],
    ['Heavy Frost Roan Varnish', 'heavy frost', 'Heavy Frost Roan Varnish'],
    ['Blanket', 'light blanket', 'Light Blanket'],
    ['Blanket', 'mottled blanket', 'Mottled Blanket'],
    ['Blanket', 'spotted blanket', 'Spotted Blanket'],
    ['Silver Smoky Black', 'rich black', 'Rich Black Silver Smoky Black'],
    ['Silver Smoky Cream', 'dark cream', 'Dark Cream Silver Smoky Cream'],
  ])('multi-word shade: %s + %s reads %s', (color, shade, expected) => {
    expect(colorWithShade(color, shade)).toBe(expected);
  });
});

// Every (color, shade) pair the breed seeds really store (shadeBias), read at run time.
function seedShadePairs(): Array<[string, string, string]> {
  const dir = join(__dirname, '../../../backend/data/breeds');
  const pairs: Array<[string, string, string]> = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.txt'))) {
    const text = readFileSync(join(dir, file), 'utf8');
    const json = /\$json\$([\s\S]*?)\$json\$/.exec(text)?.[1];
    if (!json) continue;
    const bias = (JSON.parse(json) as { shadeBias?: Record<string, Record<string, number>> })
      .shadeBias;
    for (const [color, shades] of Object.entries(bias ?? {})) {
      for (const shade of Object.keys(shades ?? {})) pairs.push([file, color, shade]);
    }
  }
  return pairs;
}

function repeats(output: string): string | null {
  const words = output.toLowerCase().split(/\s+/);
  for (let i = 1; i < words.length; i += 1) {
    if (words[i] === words[i - 1]) return `consecutive "${words[i]}"`;
  }
  for (let n = 2; n <= Math.floor(words.length / 2); n += 1) {
    const seen = new Set<string>();
    for (let i = 0; i + n <= words.length; i += 1) {
      const gram = words.slice(i, i + n).join(' ');
      if (seen.has(gram)) return `repeated phrase "${gram}"`;
      seen.add(gram);
    }
  }
  return null;
}

describe('colorWithShade over every breed seed shadeBias pair', () => {
  const pairs = seedShadePairs();

  it('finds the seed pairs', () => {
    expect(pairs.length).toBeGreaterThan(100);
  });

  it('never repeats a word in a row or a phrase, for any seed color and shade', () => {
    const failures: string[] = [];
    for (const [file, color, shade] of pairs) {
      const output = colorWithShade(color, shade);
      const problem = repeats(output);
      if (problem) failures.push(`${file}: ${color} + ${shade} -> "${output}" (${problem})`);
    }
    expect(failures).toEqual([]);
  });
});

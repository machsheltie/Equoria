/**
 * Coat shade names for the 45 colors with ruled words: the 28 colors without an earlier
 * owner-approved set (Equoria-rm07z; owner rulings Q-DESK-804..810, 2026-12-15), the
 * sixteen seal, sable, ivory and silver colors that eight breeds still held in older
 * words (Equoria-2zivy; Q-DESK-810 and the 2026-12-22 rulings on every shade), and
 * Varnish Roan (Equoria-2x8b5; Q-DESK-1080 and Q-DESK-1105 B, 2026-12-23).
 *
 * Every breed seed that carries one of these colors in shadeBias holds exactly the
 * ruled shade words, and no placeholder word (rose, wine, steel, gunmetal, peachy...)
 * is left for a player to see. The stored shade is the word (light, standard, dark,
 * mouse, slate); the horse page reads it as "Light Red Roan".
 *
 *   Red Roan, Blue Roan (805 C, no Steel): light, standard, dark
 *   Grulla (806 A): light, standard, mouse, slate, dark
 *   Silver Black (807 A): light, standard, dark
 *   Smoky Black (808 A): standard only
 *   Smoky Cream (809 A): standard, dark   Amber Champagne (809 A): light, standard
 *   every other color (810 B): light, standard, dark
 *
 * A breed whose data has always held one plain standard shade for a color keeps that
 * single shade (the breed's own uniform data, not a placeholder).
 *
 * Reads the real seed files and calls the real selectShade; no database.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const three = ['dark', 'light', 'standard'];

/** color -> the exact shade words ruled for it. */
export const ruledShades = {
  'Red Roan': three,
  'Blue Roan': three,
  Grulla: ['dark', 'light', 'mouse', 'slate', 'standard'],
  'Red Dun': three,
  'Bay Dun': three,
  'Smoky Black': ['standard'],
  Cremello: three,
  Perlino: three,
  'Smoky Cream': ['dark', 'standard'],
  'Gold Champagne': three,
  'Amber Champagne': ['light', 'standard'],
  'Classic Champagne': three,
  'Gold Cream Champagne': three,
  'Amber Cream Champagne': three,
  'Classic Cream Champagne': three,
  'Gold Champagne Dun': three,
  'Amber Champagne Dun': three,
  'Classic Champagne Dun': three,
  'Silver Bay': three,
  'Silver Black': three,
  'Silver Buckskin': three,
  'Silver Grulla': three,
  'Bay Pearl': three,
  'Black Pearl': three,
  'Buckskin Pearl': three,
  'Chestnut Pearl': three,
  'Palomino Pearl': three,
  'Smoky Black Pearl': three,
  // Equoria-2zivy: these held older words (ice, peachy, faded, rich, brushed bronze...) in eight breeds.
  'Seal Buckskin': three,
  'Seal Perlino': three,
  'Sable Champagne': three,
  'Sable Cream Champagne': three,
  'Ivory Champagne': three,
  'Silver Seal': three,
  'Silver Smoky Black': three,
  'Silver Perlino': three,
  'Silver Smoky Cream': three,
  'Silver Amber Champagne': three,
  'Silver Classic Champagne': three,
  'Silver Sable Champagne': three,
  'Silver Amber Cream Champagne': three,
  'Silver Classic Cream Champagne': three,
  'Silver Sable Cream Champagne': three,
  'Silver Ivory Champagne': three,
  // Equoria-2x8b5: roan wash, faded and peppered before.
  'Varnish Roan': three,
};

const placeholders = [
  'rose',
  'cherry',
  'rust',
  'pinkish',
  'amber',
  'wine',
  'steel',
  'cool grey',
  'charcoal',
  'silver grey',
  'burnished',
  'strawberry',
  'medium',
  'dark red',
  'faded',
  'rich chocolate',
  'ice',
  'peachy',
  'cream',
  'light cream',
  'dark cream',
  'pale',
  'golden',
  'deep',
  'rich',
  'silver',
  'tan',
  'red',
  'iron',
  'smoky',
  'brushed bronze',
  'rich black',
  'frosted',
  'icy',
  'gunmetal',
  'shadow',
  'apricot',
  'dark brown points',
  'light tan',
  'dark points',
  'light apricot',
  'reddish-brown points',
  'light pink-apricot',
  'pale apricot',
  'pale mane',
  'pale tan',
  'roan wash',
  'peppered',
];

/** The problems with one breed's shadeBias for the ruled colors (empty when it is right). */
export function shadeProblems(shadeBias) {
  const problems = [];
  for (const [color, ruled] of Object.entries(ruledShades)) {
    const shades = shadeBias?.[color];
    if (!shades) {
      continue;
    }
    const words = Object.keys(shades).sort();
    const plainStandard = words.length === 1 && words[0] === 'standard' && color !== 'Smoky Black';
    if (!plainStandard && words.join('|') !== ruled.join('|')) {
      problems.push(`${color}: ${words.join(', ')}`);
    }
    for (const word of words) {
      if (placeholders.includes(word) && !ruled.includes(word)) {
        problems.push(`${color}: placeholder ${word}`);
      }
    }
    const total = Object.values(shades).reduce((sum, weight) => sum + weight, 0);
    if (Math.abs(total - 1) > 0.002) {
      problems.push(`${color}: weights sum to ${total}`);
    }
  }
  return problems;
}

describe('the 45 colors carry exactly their ruled shades (Equoria-rm07z, Equoria-2zivy, Equoria-2x8b5)', () => {
  let rows;
  beforeAll(async () => {
    rows = await loadBreedSourceRows();
  });

  it('every breed seed holds only the ruled shade words, weighted to 1', () => {
    const bad = [];
    for (const [breed, { profile }] of rows) {
      for (const problem of shadeProblems(profile.shadeBias)) {
        bad.push(`${breed} - ${problem}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('names 45 colors', () => {
    expect(Object.keys(ruledShades)).toHaveLength(45);
  });

  it('Varnish Roan has one table in all 29 breeds that carry it, each word as common as the word it replaced', () => {
    const tables = [...rows.values()].map(({ profile }) => profile.shadeBias?.['Varnish Roan']).filter(Boolean);
    expect(tables).toHaveLength(29);
    for (const table of tables) {
      // Entries, not the object: the order of the words is part of the check.
      expect(Object.entries(table)).toEqual([
        ['standard', 0.4],
        ['dark', 0.4],
        ['light', 0.2],
      ]);
    }
  });

  it('every one of the 45 colors is carried by some breed with its full ruled set', () => {
    for (const [color, ruled] of Object.entries(ruledShades)) {
      const full = [...rows.values()].filter(({ profile }) => {
        const shades = profile.shadeBias?.[color];
        return shades && Object.keys(shades).sort().join('|') === ruled.join('|');
      });
      expect({ color, breeds: full.length > 0 }).toEqual({ color, breeds: true });
    }
  });

  it('the real shade roll only ever returns a ruled word', () => {
    const rng = seededRng(0x7a5b);
    for (const [, { profile }] of rows) {
      for (const [color, ruled] of Object.entries(ruledShades)) {
        if (!profile.shadeBias?.[color]) {
          continue;
        }
        for (let i = 0; i < 20; i++) {
          expect(ruled).toContain(selectShade(color, profile.shadeBias, i, rng));
        }
      }
    }
  });

  it('flags the old placeholder sets (the check fires on a planted violation)', () => {
    expect(shadeProblems({ 'Red Roan': { rose: 0.5, wine: 0.5 } }).length).toBeGreaterThan(0);
    expect(shadeProblems({ 'Blue Roan': { steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 } }).length).toBeGreaterThan(0);
    expect(shadeProblems({ 'Smoky Black': { faded: 0.5, 'rich chocolate': 0.5 } }).length).toBeGreaterThan(0);
    expect(shadeProblems({ 'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 } })).toHaveLength(
      3,
    );
    expect(shadeProblems({ 'Ivory Champagne': { ice: 0.5, peachy: 0.5 } })).toHaveLength(3);
    expect(shadeProblems({ 'Varnish Roan': { 'roan wash': 0.4, peppered: 0.4, faded: 0.2 } })).toHaveLength(4);
    expect(shadeProblems({ Grulla: { light: 0.5, standard: 0.5 } }).length).toBeGreaterThan(0);
    expect(shadeProblems({ 'Red Roan': { light: 0.4, standard: 0.4, dark: 0.4 } }).length).toBeGreaterThan(0);
    expect(shadeProblems({ 'Red Roan': { light: 0.3, standard: 0.4, dark: 0.3 } })).toEqual([]);
  });
});

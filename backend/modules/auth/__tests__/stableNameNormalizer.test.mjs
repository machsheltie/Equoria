/**
 * Equoria-e31ko.2 (design draft CR-16): the stable-name normalizer and its code-point
 * length. Pure functions, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import {
  normalizeStableName,
  stableNameLength,
  stableNameMaxLength,
  stableNameMinLength,
} from '../validators/stableName.mjs';

describe('normalizeStableName', () => {
  it('leaves an ordinary name, apostrophes and accents alone', () => {
    expect(normalizeStableName("Moonlit Meadow's Barn")).toBe("Moonlit Meadow's Barn");
    expect(normalizeStableName('Écurie des Étoiles')).toBe('Écurie des Étoiles');
  });

  it('returns an empty name (so the length check refuses it) for a lone surrogate', () => {
    for (const raw of ['ab\ud83d', '\ude00abc', 'Moon\ud83dlight']) {
      expect(normalizeStableName(raw)).toBe('');
    }
    expect(normalizeStableName('Moon \u{1F40E} light')).toBe('Moon \u{1F40E} light');
  });

  it('removes bidirectional formatting controls', () => {
    const controls = '؜‎‏‪‫‬‭‮⁦⁧⁨⁩';
    expect(normalizeStableName(`Sun${controls}rise`)).toBe('Sunrise');
  });

  it('removes C0 and C1 controls, NUL, zero-width space and the byte-order mark', () => {
    expect(normalizeStableName('a\u0000b\u0007c\u001fd\u007fe\u0085f\u009fg​h﻿i')).toBe('abcdefghi');
  });

  it('turns tabs, line feeds and carriage returns into single spaces', () => {
    expect(normalizeStableName('Iron\tGate\nFarm\r\nHold')).toBe('Iron Gate Farm Hold');
  });

  // Owner ruling Q-DESK-1265 A: the name is kept as typed, as ordinary letters.
  it('keeps text that looks like markup or code exactly as typed', () => {
    for (const typed of [
      'Starlight <b>Farm</b>',
      'Hay < Oats > Straw',
      'data: Farm',
      'javascript: Acres',
      'on time = always',
      '&lt;b&gt;',
    ]) {
      expect(normalizeStableName(typed)).toBe(typed);
    }
  });

  it('applies NFC after the removals, so a removed character cannot leave a decomposed pair', () => {
    const decomposed = 'Café';
    expect(normalizeStableName(decomposed)).toBe('Café');
    // A zero-width space between the letter and its accent is removed first, then NFC joins them.
    expect(normalizeStableName('Cafe​́')).toBe('Café');
  });

  it('collapses runs of spaces and trims', () => {
    expect(normalizeStableName('   Oak    Hollow  ')).toBe('Oak Hollow');
    expect(normalizeStableName('\n\t Oak \t\n Hollow \r')).toBe('Oak Hollow');
  });

  it('answers empty for a name made only of removable characters', () => {
    expect(normalizeStableName('​‮ \t\n')).toBe('');
  });

  it.each([[null], [undefined], [42], [{}], [['Moonlit']], [true]])('refuses %p, which is not text', value => {
    expect(() => normalizeStableName(value)).toThrow(TypeError);
  });
});

describe('stableNameLength', () => {
  it('counts Unicode code points, not UTF-16 units', () => {
    expect(stableNameLength('abc')).toBe(3);
    expect(stableNameLength('\u{1F40E}'.repeat(40))).toBe(40);
    expect('\u{1F40E}'.repeat(40).length).toBe(80);
  });

  it('counts a decomposed name after normalization, not before', () => {
    const decomposed = 'é'.repeat(40);
    expect(stableNameLength(decomposed)).toBe(80);
    expect(stableNameLength(normalizeStableName(decomposed))).toBe(40);
  });

  it('keeps the bounds at 3 to 40', () => {
    expect([stableNameMinLength, stableNameMaxLength]).toEqual([3, 40]);
  });
});

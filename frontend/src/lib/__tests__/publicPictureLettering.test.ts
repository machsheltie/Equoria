/**
 * Public SVG stand-in lettering guard (Equoria-lemqd).
 *
 * Owner ruling Q-DESK-1234 (2026-12-28): every letter and number a player sees
 * must use Stacey's selected fonts (Dragon Tales, Basteleur Bold, Basteleur
 * Moonlight, Whisperleaf, Proda Sans, Artavion Mono) — nowhere any other.
 *
 * An SVG served from `frontend/public` and rendered as an `<img>` cannot load
 * the page's self-hosted `@font-face` files, so any `<text>` element inside it
 * falls back to a generic browser font. Every public SVG must therefore have
 * no `<text>` elements (the surrounding page's `alt` text and HTML copy carry
 * the words instead).
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const publicDir = join(process.cwd(), 'public');

const expectedStandInSvgs = [
  'placeholder.svg',
  'images/breeds/category-draft.svg',
  'images/breeds/category-gaited.svg',
  'images/breeds/category-pony.svg',
  'images/breeds/category-sport.svg',
];

function collectSvgFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSvgFiles(fullPath));
    } else if (/\.svg$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

const textElementPattern = /<(?:text|tspan|textPath)\b[^>]*>/gi;

describe('public SVG picture lettering (Equoria-lemqd)', () => {
  const svgPaths = collectSvgFiles(publicDir);
  const relativeSvgPaths = svgPaths.map((p) => relative(publicDir, p).replace(/\\/g, '/'));

  it('finds every stand-in SVG under frontend/public (at least five)', () => {
    expect(svgPaths.length).toBeGreaterThanOrEqual(5);
    for (const expected of expectedStandInSvgs) {
      expect(relativeSvgPaths).toContain(expected);
    }
  });

  it('contains no <text> elements in any SVG under frontend/public', () => {
    const violations: string[] = [];
    for (const fullPath of svgPaths) {
      const rel = relative(publicDir, fullPath).replace(/\\/g, '/');
      const content = readFileSync(fullPath, 'utf8');
      const matches = content.match(textElementPattern);
      if (matches) {
        for (const tag of matches) {
          violations.push(`${rel}: ${tag}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it.each(expectedStandInSvgs)('%s preserves its viewBox and horse silhouette shapes', (rel) => {
    const content = readFileSync(join(publicDir, rel), 'utf8');
    expect(content).toContain('<svg ');
    expect(content).toContain('viewBox="0 0 400 300"');
    expect(content).toContain('<rect ');
    expect(content).toContain('<g ');
    expect(content).toContain('<ellipse ');
    expect(content).toContain('<path ');
  });
});

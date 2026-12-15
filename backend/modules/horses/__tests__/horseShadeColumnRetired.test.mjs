/**
 * No code reads or writes the retired standalone Horse.shade column
 * (Equoria-u7xr5.3, owner ruling 2026-12-03 #2): Horse.phenotype.shade is the
 * sole stored shade.
 *
 *   1. The Horse model in the Prisma schema has no `shade` field, and the newest
 *      migration that touches the column drops it.
 *   2. No source file under backend/, frontend/src/, scripts/, tests/ or
 *      packages/database/ (migrations aside) reads or writes the column: raw
 *      SQL on it, a Prisma select of it, a horse row's `.shade`, a
 *      standalone-shade input, or createHorse writing it.
 *   3. Each detector fires on a planted violation and passes phenotype shades.
 *
 * Reads files only, so it opts out of the lock.
 *
 * @gameWideLock none
 */

import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPrismaSchema } from '../../../../scripts/lib/prismaSchemaFiles.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const SELF = fileURLToPath(import.meta.url);
const prismaSchemaRoot = path.join(REPO, 'packages/database/prisma');
const MIGRATIONS = path.join(REPO, 'packages/database/prisma/migrations');

const scannedRoots = ['backend', 'frontend/src', 'scripts', 'tests', 'packages/database'];
const skippedDirs = new Set([
  'node_modules',
  'coverage',
  'dist',
  'build',
  'generated',
  'playwright-report',
  'test-results',
  '.archive',
]);
const sourceExtensions = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx', '.mts']);

/** Each detector names one way code could still reach the retired column. */
const detectors = {
  rawSqlColumn: /\b(?:h|horses)\.(?:"shade"|shade)\b/,
  rawSqlPredicate: /\bshade\s+IS\s+(?:NOT\s+)?(?:DISTINCT\s+FROM|NULL)\b/i,
  rawSqlAssignment: /(?<![.\w])"?shade"?\s*=\s*\$\{/,
  prismaSelect: /\bshade\s*:\s*true\b/,
  horseRowRead: /\b(?:horse|horseRow|row|h|foal|sire|dam|mare|stallion|parent)\??\.shade\b/,
  standaloneInput: /(?<!['"`])\bstandaloneShade\b/,
  createHorseWrite: /\.\.\.\(\s*shade\s*&&/,
};

function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const full = path.join(dir, entry.name);
      if (skippedDirs.has(entry.name) || full === MIGRATIONS || entry.name.startsWith('.')) {
        continue;
      }
      out.push(...sourceFiles(full));
    } else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function violationsIn(text) {
  const found = [];
  text.split('\n').forEach((line, index) => {
    for (const [name, pattern] of Object.entries(detectors)) {
      if (pattern.test(line)) {
        found.push({ line: index + 1, detector: name, text: line.trim() });
      }
    }
  });
  return found;
}

describe('Equoria-u7xr5.3: the standalone Horse.shade column is retired', () => {
  it('the Horse model has no shade field and the newest migration touching the column drops it', () => {
    const schema = readPrismaSchema(prismaSchemaRoot);
    const horseModel = schema.match(/^model Horse \{[\s\S]*?^\}/m);
    expect(horseModel).not.toBeNull();
    expect(horseModel[0]).not.toMatch(/^\s*shade\s/m);
    expect(horseModel[0]).toMatch(/^\s*phenotype\s+Json\?/m);

    const touching = fs
      .readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
      .filter(name => {
        const file = path.join(MIGRATIONS, name, 'migration.sql');
        return fs.existsSync(file) && /"shade"\s+TEXT|DROP COLUMN\s+"shade"/.test(fs.readFileSync(file, 'utf8'));
      });
    const newest = touching.at(-1);
    expect(newest).toBe('20261208100000_retire_horse_shade_column');
    expect(fs.readFileSync(path.join(MIGRATIONS, newest, 'migration.sql'), 'utf8')).toMatch(
      /"horses"\s+DROP COLUMN\s+"shade"/,
    );
  });

  it('no source file reads or writes the column', () => {
    const offenders = [];
    for (const root of scannedRoots) {
      for (const file of sourceFiles(path.join(REPO, root))) {
        if (file === SELF) {
          continue;
        }
        for (const hit of violationsIn(fs.readFileSync(file, 'utf8'))) {
          offenders.push(
            `${path.relative(REPO, file).replaceAll('\\', '/')}:${hit.line} [${hit.detector}] ${hit.text}`,
          );
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('each detector fires on a planted violation and passes phenotype shades', () => {
    const planted = {
      rawSqlColumn: 'SELECT h.id, h.shade FROM horses h',
      rawSqlPredicate: 'AND shade IS NOT DISTINCT FROM ${x}::text',
      rawSqlAssignment: '        shade = ${shade},',
      prismaSelect: 'select: { id: true, shade: true },',
      horseRowRead: 'const value = horse.shade;',
      standaloneInput: 'buildLegacySeedPigmentBlock({ horseId, phenotype, standaloneShade: s })',
      createHorseWrite: '...(shade && { shade }),',
    };
    for (const [name, line] of Object.entries(planted)) {
      expect({ name, fired: violationsIn(line).map(hit => hit.detector) }).toEqual({
        name,
        fired: expect.arrayContaining([name]),
      });
    }

    const clean = [
      'const shade = phenotype.shade;',
      'colorWithShade(horse.phenotype?.colorName, horse.phenotype?.shade)',
      "const phenotype = { colorName: 'Bay', shade: 'standard' };",
      "next.shade = sameColor ? oldShade : 'standard';",
      "const labelSources = new Set(['colorName', 'phenotypeShade', 'standaloneShade', 'none']);",
      "AND p.shade = COALESCE(h.\"phenotype\"->>'shade', 'standard')",
      'shade: text(phenotype.shade),',
    ];
    for (const line of clean) {
      expect({ line, hits: violationsIn(line) }).toEqual({ line, hits: [] });
    }
  });
});

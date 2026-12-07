#!/usr/bin/env node
// Doctrine: Equoria has no weather and no stress anywhere in the game
// (owner rulings 2026-10-16 "no weather/seasons", 2026-10-26 "NO stress, ever",
// and the 2026-12-07 directive "no weather or stress references in game at all",
// Equoria-po2ia). The words must not appear in production game code or content:
// not as a column, enum value, route, constant, identifier, comment or player
// text. Comments that cite the ruling use other words ("that measure does not
// exist").
//
// MATCH: case-insensitive substring "stress" or "weather", which covers every
// spelling form (stressLevel, STRESS_LEVEL, weather_immunity, WeatherType,
// stressed, weathered). The only real English words that contain "stress"
// without being the banned concept are distress, mistress and seamstress; those
// three are removed from the line before matching. No per-line allowlist
// exists, by design: a line is clean or it is reworded.
//
// SCOPE (production game code and content): backend (minus tests), frontend/src
// (minus tests), frontend/public text files, the Prisma schema, and the
// player/API-facing docs (docs/features, docs/design-system,
// docs/api-contracts-backend). OUT OF SCOPE: migration history, docs/.archive,
// docs/audits, EquoriaBible and the vault (history / owner files), and tests.
// Tests that assert absence are exempt by PATH PATTERN only (__tests__/,
// tests/, test/ directories and *.test.* / *.spec.* files).
//
// Exit 0 clean, 1 on violations.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walkFiles } from '../lib/doctrine-scan-patterns.mjs';

const __filename = fileURLToPath(import.meta.url);
const defaultRepoRoot = path.resolve(path.dirname(__filename), '..', '..');

// Directories and single files scanned, relative to the repo root.
export const scanRoots = [
  'backend',
  'frontend/src',
  'frontend/public',
  'docs/features',
  'docs/design-system',
  'docs/api-contracts-backend',
];
export const scanFiles = ['packages/database/prisma/schema.prisma'];

const skipDirNames = new Set([
  'node_modules',
  '__tests__',
  'tests',
  'test',
  'coverage',
  'dist',
  'build',
  'logs',
  '.git',
]);
const textExtensions = new Set([
  '.mjs',
  '.js',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.json',
  '.md',
  '.txt',
  '.sql',
  '.prisma',
  '.css',
  '.html',
  '.svg',
  '.yml',
  '.yaml',
  '.csv',
  '.xml',
]);
const maxBytes = 2 * 1024 * 1024;

export const bannedRx = /stress|weather/i;
const realWordRx = /(?:di|mi|seam)stress/gi;

function isTestFile(name) {
  return /\.(test|spec)\.[^.]+$/.test(name);
}

function isScannedFile(name) {
  if (isTestFile(name)) return false;
  if (/lock\.json$/.test(name)) return false;
  return textExtensions.has(path.extname(name).toLowerCase());
}

function scanText(rel, source, violations) {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const probe = lines[i].replace(realWordRx, '');
    if (bannedRx.test(probe)) {
      violations.push({ file: rel, line: i + 1, snippet: lines[i].trim().slice(0, 120) });
    }
  }
}

/**
 * Scan the production game tree under `repoRoot` and return every violation.
 * Parameterised on the root so a test can plant a mention in a temporary copy.
 *
 * @param {string} repoRoot
 * @returns {{file: string, line: number, snippet: string}[]}
 */
export function scanWeatherAndStress(repoRoot) {
  const violations = [];
  const roots = scanRoots.map((r) => path.join(repoRoot, r));
  const files = walkFiles(roots, {
    skipDir: (name) => skipDirNames.has(name),
    includeFile: (name) => isScannedFile(name),
  });
  for (const rel of scanFiles) {
    const full = path.join(repoRoot, rel);
    if (fs.existsSync(full)) files.push(full);
  }
  for (const file of files) {
    const stat = fs.statSync(file);
    if (stat.size > maxBytes) continue;
    const rel = path.relative(repoRoot, file).split(path.sep).join('/');
    scanText(rel, fs.readFileSync(file, 'utf8'), violations);
  }
  return violations;
}

function main() {
  const violations = scanWeatherAndStress(defaultRepoRoot);
  if (violations.length === 0) {
    process.stdout.write(
      '[no-weather-or-stress] OK — no weather or stress wording in production game code or content (Equoria-po2ia)\n'
    );
    process.exit(0);
  }
  process.stderr.write(
    `[no-weather-or-stress] FAIL — ${violations.length} mention(s) of weather or stress.\n` +
      '  Owner rulings 2026-10-16 and 2026-10-26, directive 2026-12-07: Equoria has no weather and\n' +
      '  no stress, anywhere. Remove the mention. A comment that cites the ruling should say\n' +
      '  "that measure does not exist" instead of naming it. Tests that assert absence belong in\n' +
      '  __tests__/ or *.test.* files.\n\n'
  );
  for (const v of violations) {
    process.stderr.write(`  ${v.file}:${v.line}  ${v.snippet}\n`);
  }
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}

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
// stressed, weathered). "distress" is the same concept and is blocked. The only
// real word allowed is "seamstress" (a profession in the game), matched
// CASE-SENSITIVELY as a whole word (lowercase, or capitalised at a sentence
// start; plural "seamstresses"); it is removed from the line before matching.
// seamStress, SeamStress, SEAMSTRESS, seamstressRate and seamstresstress are all
// still flagged. No per-line allowlist exists, by design: a line is clean or it
// is reworded.
//
// SCOPE (production game code and content): backend (minus tests), frontend/src
// (minus tests), frontend/index.html, frontend/public text files, the Prisma schema, and the
// player/API-facing docs (docs/features, docs/design-system,
// docs/api-contracts-backend). OUT OF SCOPE: migration history, docs/.archive,
// docs/audits, EquoriaBible and the vault (history / owner files), and tests.
// Tests that assert absence are exempt by PATH PATTERN only: __tests__
// directories at any depth, *.test.* files, and the two legacy test roots
// backend/tests/ and frontend/src/test/ (anchored by full path from the repo
// root, never by folder name). Folders named tests, test, build, logs, dist or
// coverage elsewhere, *.spec.* files and marker-named files are all scanned.
//
// The Jest cache folder (.jest-cache) is skipped: it is a generated copy of paths.
// COMPLETENESS: the check fails (exit 2) when a required scan root or file is
// missing, or when zero files were scanned, so a moved folder can never turn the
// gate into a silent pass. Symlinks and junctions inside a scan root are never
// followed by the file walk, so each one is reported as a violation (line 0)
// instead of being skipped silently. Files are scanned whatever their size.
//
// Exit 0 clean, 1 on violations, 2 on an incomplete scan.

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
export const scanFiles = ['packages/database/prisma/schema.prisma', 'frontend/index.html'];

const skipDirNames = new Set(['node_modules', '__tests__', '.git', '.jest-cache']);
// Legacy test roots, anchored by full path from the repo root.
const skipDirPaths = new Set(['backend/tests', 'frontend/src/test']);
const textExtensions = new Set([
  '.mjs',
  '.cts',
  '.mts',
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
  '.scss',
  '.less',
  '.example',
  '.html',
  '.htm',
  '.webmanifest',
  '.svg',
  '.yml',
  '.yaml',
  '.csv',
  '.xml',
]);
// Lock files are generated and huge; matched by exact name, never by suffix.
const lockFileNames = new Set(['package-lock.json', 'npm-shrinkwrap.json']);

export const bannedRx = /stress|weather/i;
const realWordRx = /\b[Ss]eamstress(?:es)?\b/g;

function isTestFile(name) {
  return /\.test\.[^.]+$/.test(name);
}

function isScannedFile(name) {
  if (isTestFile(name)) return false;
  if (lockFileNames.has(name)) return false;
  const ext = path.extname(name).toLowerCase();
  // Extensionless files (Dockerfile, LICENSE, dotfiles) are scanned, except real
  // environment files, which hold secrets and are never tracked.
  if (ext === '') return !/^\.env(\.|$)/.test(name);
  return textExtensions.has(ext);
}

// Binary content (a NUL byte in the first 8 KB) is not text and is skipped.
function looksBinary(buffer) {
  return buffer.subarray(0, 8192).includes(0);
}

function findSymlinks(repoRoot, roots) {
  const found = [];
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!skipDirNames.has(entry.name)) found.push(full);
      } else if (entry.isDirectory() && !isSkippedDir(repoRoot, entry.name, full)) {
        visit(full);
      }
    }
  };
  for (const root of roots) visit(root);
  return found;
}

function isSkippedDir(repoRoot, name, full) {
  return (
    skipDirNames.has(name) ||
    skipDirPaths.has(path.relative(repoRoot, full).split(path.sep).join('/'))
  );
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
 * Scan the production game tree under `repoRoot`. Parameterised on the root so a
 * test can plant a mention in a temporary copy.
 *
 * @param {string} repoRoot
 * @returns {{violations: {file: string, line: number, snippet: string}[], filesScanned: number, missing: string[]}}
 */
export function scanWeatherAndStressDetailed(repoRoot) {
  const violations = [];
  const missing = [];
  const roots = scanRoots.map((r) => path.join(repoRoot, r));
  for (const rel of scanRoots) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) missing.push(rel);
  }
  const files = walkFiles(roots, {
    skipDir: (name, full) => isSkippedDir(repoRoot, name, full),
    includeFile: (name) => isScannedFile(name),
    includePlantArtifacts: true,
  });
  for (const rel of scanFiles) {
    const full = path.join(repoRoot, rel);
    if (fs.existsSync(full)) files.push(full);
    else missing.push(rel);
  }
  for (const link of findSymlinks(repoRoot, roots)) {
    const rel = path.relative(repoRoot, link).split(path.sep).join('/');
    violations.push({
      file: rel,
      line: 0,
      snippet: 'symlink or junction inside a scan root is never scanned',
    });
  }
  let filesScanned = 0;
  for (const file of files) {
    const rel = path.relative(repoRoot, file).split(path.sep).join('/');
    let buffer;
    try {
      buffer = fs.readFileSync(file);
    } catch (err) {
      if (err.code === 'ENOENT') continue; // a concurrent run removed the file
      throw err;
    }
    if (looksBinary(buffer)) continue;
    filesScanned++;
    scanText(rel, buffer.toString('utf8'), violations);
  }
  return { violations, filesScanned, missing };
}

/** Violations only; see scanWeatherAndStressDetailed for completeness data. */
export function scanWeatherAndStress(repoRoot) {
  return scanWeatherAndStressDetailed(repoRoot).violations;
}

function main() {
  const { violations, filesScanned, missing } = scanWeatherAndStressDetailed(defaultRepoRoot);
  if (missing.length > 0 || filesScanned === 0) {
    process.stderr.write(
      `[no-weather-or-stress] FAIL - incomplete scan: ${filesScanned} file(s) scanned; ` +
        `missing required path(s): ${missing.length > 0 ? missing.join(', ') : 'none'}.\n` +
        '  A scan root or file moved. Update scanRoots/scanFiles to the new location.\n'
    );
    process.exit(2);
  }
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

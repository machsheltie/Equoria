#!/usr/bin/env node
/**
 * Prisma multi-file schema location doctrine (Equoria-q4uem.23).
 *
 * Prisma commands must target the schema directory, not the configuration
 * file. Pointing a command at `schema.prisma` after the bounded-context split
 * silently drops every model in `models/`. This check scans the live command
 * and parser roots, while deliberately leaving documentation and migration
 * history out of scope.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainScript } from '../preflight/isMainScript.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(scriptDir, '..', '..');

export const livePrismaConsumerRoots = Object.freeze([
  '.github/workflows',
  'backend/scripts',
  'backend/tests/config',
  'packages/database',
  'scripts',
]);

const sourceExtensions = new Set(['.json', '.mjs', '.sh', '.yml', '.yaml']);
const legacyTargetPattern = /--schema(?:=|\s+)["'`]?([^\s"'`]+schema\.prisma)(?:["'`\s),;}]|$)/g;
const schemaPathPattern = /\b(?:schemaPath|schemaFile)\b[^\n=]*=\s*[^;\n]*schema\.prisma/g;

function listFiles(dir, files = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return files;
    throw error;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, files);
    else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

function lineOf(source, index) {
  return source.slice(0, index).split(/\r?\n/).length;
}

/**
 * Find live source locations that still point Prisma at one schema.prisma file.
 *
 * @param {string} [repoRoot] repository root to inspect
 * @returns {Array<{file: string, line: number, kind: string, text: string}>}
 */
export function findLegacyPrismaSchemaTargets(repoRoot = defaultRepoRoot) {
  const findings = [];
  const seen = new Set();
  const add = (file, line, kind, text) => {
    const rel = path.relative(repoRoot, file).split(path.sep).join('/');
    const key = `${rel}:${line}:${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file: rel, line, kind, text: text.trim() });
  };

  for (const root of livePrismaConsumerRoots) {
    for (const file of listFiles(path.join(repoRoot, root))) {
      const source = fs.readFileSync(file, 'utf8');
      if (path.basename(file) === 'package.json') {
        let packageJson;
        try {
          packageJson = JSON.parse(source);
        } catch {
          continue;
        }
        const configured = packageJson.prisma?.schema;
        if (typeof configured === 'string' && /schema\.prisma$/.test(configured)) {
          add(file, lineOf(source, source.indexOf(configured)), 'package-config', configured);
        }
      }
      for (const match of source.matchAll(legacyTargetPattern)) {
        add(file, lineOf(source, match.index), 'cli-target', match[0]);
      }
      for (const match of source.matchAll(schemaPathPattern)) {
        add(file, lineOf(source, match.index), 'schema-path', match[0]);
      }
    }
  }

  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

function main() {
  const findings = findLegacyPrismaSchemaTargets(process.argv[2] ?? defaultRepoRoot);
  if (findings.length === 0) {
    console.log('[prisma-schema-targets] OK — live Prisma consumers target the schema directory');
    return;
  }
  console.error('[prisma-schema-targets] FAIL — live Prisma consumers still target schema.prisma:');
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line} ${finding.kind}: ${finding.text}`);
  }
  process.exitCode = 1;
}

if (isMainScript(import.meta.url)) {
  main();
}

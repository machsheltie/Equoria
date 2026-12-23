import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

export const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const skippedDirs = new Set([
  'node_modules',
  '__tests__',
  'tests',
  'coverage',
  'coverage-security',
  'scripts',
]);

export function productionFiles(dir = backendDir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return skippedDirs.has(entry.name) ? [] : productionFiles(path);
    }
    return /\.(mjs|js|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

export const relativeProductionPath = path => relative(backendDir, path).split(sep).join('/');

export const moduleImportPattern = moduleSource =>
  new RegExp(`(?:from\\s*|import\\s*(?:\\(\\s*)?)['"][^'"]*${moduleSource}\\.mjs['"]`);

export const matchingProductionFiles = (files, pattern) =>
  files
    .filter(file => pattern.test(readFileSync(file, 'utf8')))
    .map(relativeProductionPath)
    .sort();

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const importersOf = (files, moduleName) =>
  matchingProductionFiles(files, moduleImportPattern(escapeRegExp(moduleName)));

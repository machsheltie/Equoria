#!/usr/bin/env node
// Doctrine (Equoria-e31ko.2, crest design draft CA-15 and CA-15a): the crest art on disk,
// the manifest and the catalog must agree, so nothing is offered before its art exists.
//
// Fails when:
//   - a catalog piece (shape, split pattern, emblem, banner shape) lacks a manifest layer,
//     or the placeholder shield has none;
//   - a file id is reused, is not six lowercase letters or digits, or equals a catalog id;
//   - a released layer lacks a file in any tier it declares (an optional layer may have
//     no files at all, but not some of its tiers);
//   - a file exists in a tier the layer does not declare, or is not in the manifest, or
//     its name differs in case from the manifest's, or a tier folder is unknown;
//   - a file's extension is not its tier's format, or its magic bytes disagree;
//   - a file has no alpha or is animated (PNG must be 8-bit RGBA; WebP must carry alpha
//     and no animation; a simple lossy VP8 file is refused);
//   - a file's pixel size is not its layer's tier size (crest and banner layers differ);
//   - the catalog is `ready` while a starter option or layer is not released;
//   - the append-only content ledger fails (scripts/lib/crestAssetLedger.mjs);
//   - a production backend file imports the crest test catalog fixture.
//
// "Catalog dark until art lands" (CD-14): while no option is released and no file exists,
// the check passes; the ledger is then empty. Nothing in the repository offers a crest.
//
// `--append-ledger` adds ledger entries for new files (it never edits or removes one).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  appendMissingEntries,
  checkLedger,
  ledgerRelPath,
  ledgerText,
  listPublishedFiles,
  parseLedger,
  readLedgerBase,
  resolveBaseRef,
} from '../lib/crestAssetLedger.mjs';
import { readImageHeader } from './check-avatar-assets.mjs';
import { isMainScript } from '../preflight/isMainScript.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const tierNames = ['full', 'mid', 'badge'];
const fileIdPattern = /^[0-9a-z]{6}$/;

function listFiles(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [];
}

function walkProduction(dir, out) {
  for (const entry of listFiles(dir)) {
    if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name === 'tests') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkProduction(full, out);
    } else if (/\.(mjs|js|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const optionIds = (catalog) =>
  [catalog.shapes, catalog.fieldPatterns, catalog.emblems, catalog.bannerCuts, catalog.colors]
    .flat()
    .map((option) => option.id);

/** Every layer each catalog piece must have in the manifest. */
function requiredLayers(catalog) {
  const required = [];
  const splitPatterns = catalog.fieldPatterns.filter((pattern) => pattern.plain !== true);
  for (const shape of catalog.shapes) {
    for (const name of ['field', 'border', 'shade']) {
      required.push({ what: `shape ${shape.id}`, kind: 'crest', match: { name, shape: shape.id } });
    }
    for (const pattern of splitPatterns) {
      required.push({
        what: `shape ${shape.id} with pattern ${pattern.id}`,
        kind: 'crest',
        match: { name: 'patternMask', shape: shape.id, pattern: pattern.id },
      });
    }
  }
  for (const emblem of catalog.emblems) {
    for (const name of ['emblem', 'emblemDetail']) {
      required.push({
        what: `emblem ${emblem.id}`,
        kind: 'crest',
        match: { name, emblem: emblem.id },
      });
    }
  }
  for (const cut of catalog.bannerCuts) {
    for (const name of ['cloth', 'trim', 'shade', 'hardware']) {
      required.push({
        what: `banner shape ${cut.id}`,
        kind: 'banner',
        match: { name, cut: cut.id },
      });
    }
  }
  required.push({
    what: 'the placeholder shield',
    kind: 'crest',
    match: { name: 'placeholderShield' },
  });
  return required;
}

const sameLayer = (layer, match) =>
  Object.keys(match).length === Object.keys(layer).length &&
  Object.entries(match).every(([key, value]) => layer[key] === value);

/**
 * @returns {string[]} one message per violation; empty when the check passes
 */
export function checkCrestAssets({
  catalog,
  manifest,
  formats,
  sizes,
  assetRoot,
  backendRoot,
  ledger,
}) {
  const violations = [];
  const describe = (row) =>
    `${row.kind} layer ${row.fileId} (${Object.values(row.layer).join(' ')})`;

  for (const need of requiredLayers(catalog)) {
    if (!manifest.some((row) => row.kind === need.kind && sameLayer(row.layer, need.match))) {
      violations.push(`${need.what} has no manifest entry for ${need.match.name}`);
    }
  }

  const catalogIds = new Set(optionIds(catalog));
  const seenIds = new Set();
  const expectedByTier = Object.fromEntries(tierNames.map((tier) => [tier, new Map()]));
  for (const row of manifest) {
    if (seenIds.has(row.fileId)) {
      violations.push(`file id reused: ${row.fileId}`);
    }
    seenIds.add(row.fileId);
    if (!fileIdPattern.test(row.fileId)) {
      violations.push(`file id ${row.fileId} is not six lowercase letters or digits`);
    }
    if (catalogIds.has(row.fileId)) {
      violations.push(`file id ${row.fileId} is also a catalog id (the namespaces stay apart)`);
    }
    for (const tier of row.tiers) {
      if (!expectedByTier[tier]) {
        violations.push(`${describe(row)} declares the unknown tier ${tier}`);
        continue;
      }
      expectedByTier[tier].set(`${row.fileId}.${formats[tier]}`, row);
    }
  }

  const exists = (tier, name) => fs.existsSync(path.join(assetRoot, tier, name));
  for (const row of manifest) {
    if (!row.released) {
      continue;
    }
    const present = row.tiers.filter(
      (tier) => expectedByTier[tier] && exists(tier, `${row.fileId}.${formats[tier]}`)
    );
    if (row.optional && present.length === 0) {
      continue;
    }
    for (const tier of row.tiers) {
      const name = `${row.fileId}.${formats[tier]}`;
      if (expectedByTier[tier] && !exists(tier, name)) {
        violations.push(`released ${describe(row)} has no ${tier} file ${name}`);
      }
    }
  }

  for (const tier of tierNames) {
    for (const entry of listFiles(path.join(assetRoot, tier))) {
      const where = `${tier}/${entry.name}`;
      if (!entry.isFile()) {
        violations.push(`${where} is not a file`);
        continue;
      }
      const row = expectedByTier[tier].get(entry.name);
      if (!row) {
        violations.push(`${where} is not in the manifest for that tier`);
        continue;
      }
      const buffer = fs.readFileSync(path.join(assetRoot, tier, entry.name));
      const header = readImageHeader(buffer, formats[tier]);
      const size = sizes[row.kind][tier];
      if (!header) {
        violations.push(`${where} is not a ${formats[tier]} file (magic bytes disagree)`);
      } else if (header.lossySimple) {
        violations.push(`${where} is a simple lossy WebP with no alpha`);
      } else if (!header.alpha) {
        violations.push(`${where} has no alpha (8-bit RGBA PNG, or WebP with alpha, is required)`);
      } else if (header.animated) {
        violations.push(`${where} is animated`);
      } else if (header.width !== size.width || header.height !== size.height) {
        violations.push(
          `${where} is ${header.width}x${header.height}, the ${row.kind} ${tier} tier is ${size.width}x${size.height}`
        );
      }
    }
  }
  for (const entry of listFiles(assetRoot)) {
    if (!(entry.isDirectory() && tierNames.includes(entry.name))) {
      violations.push(`${entry.name} is not a tier folder`);
    }
  }

  if (catalog.ready === true) {
    const lists = {
      shapes: catalog.shapes,
      fieldPatterns: catalog.fieldPatterns,
      emblems: catalog.emblems,
      bannerCuts: catalog.bannerCuts,
      colors: catalog.colors,
    };
    for (const [list, options] of Object.entries(lists)) {
      for (const option of options) {
        if (!option.released && !option.retired) {
          violations.push(`catalog is ready but ${list} option ${option.id} is not released`);
        }
      }
    }
    for (const row of manifest) {
      if (!row.released) {
        violations.push(`catalog is ready but ${describe(row)} is not released`);
      }
    }
  }

  if (ledger) {
    violations.push(
      ...checkLedger({
        text: ledger.text,
        published: listPublishedFiles(assetRoot),
        base: ledger.base,
        manifestNamesFiles: manifest.some((row) => row.released),
      })
    );
  }

  if (backendRoot) {
    for (const file of walkProduction(backendRoot, [])) {
      if (fs.readFileSync(file, 'utf8').includes('crestTestCatalog')) {
        violations.push(
          `production file imports the crest test catalog: ${path.relative(backendRoot, file)}`
        );
      }
    }
  }
  return violations;
}

async function main() {
  const rules = path.join(repoRoot, 'backend', 'modules', 'users', 'rules');
  const { crestCatalog } = await import(pathToFileURL(path.join(rules, 'crestCatalog.mjs')));
  const { crestAssetManifest, crestTierFormats, crestTierSizes } = await import(
    pathToFileURL(path.join(rules, 'crestAssetManifest.mjs'))
  );
  const assetRoot = path.join(repoRoot, 'frontend', 'public', 'images', 'crest');
  const ledgerPath = path.join(repoRoot, ledgerRelPath);
  const ledgerCurrent = fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8') : null;

  if (process.argv.includes('--append-ledger')) {
    const parsed = ledgerCurrent === null ? { ok: true, files: {} } : parseLedger(ledgerCurrent);
    if (!parsed.ok) {
      console.error(`check-crest-assets: the ledger ${parsed.why}; not touched`);
      process.exit(1);
    }
    const next = appendMissingEntries(parsed.files, listPublishedFiles(assetRoot));
    fs.writeFileSync(ledgerPath, ledgerText(next));
    console.log(`check-crest-assets: ledger has ${Object.keys(next).length} entries`);
    return;
  }

  const violations = checkCrestAssets({
    catalog: crestCatalog,
    manifest: crestAssetManifest(crestCatalog, crestTierFormats),
    formats: crestTierFormats,
    sizes: crestTierSizes,
    assetRoot,
    backendRoot: path.join(repoRoot, 'backend'),
    ledger: {
      text: ledgerCurrent,
      base: readLedgerBase({ repoRoot, baseRef: resolveBaseRef({ repoRoot }) }),
    },
  });
  if (violations.length > 0) {
    console.error('check-crest-assets: FAIL');
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }
}

if (isMainScript(import.meta.url)) {
  await main();
}

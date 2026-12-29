#!/usr/bin/env node
// Doctrine (Equoria-e31ko.1, avatar design draft A-15): the avatar art on disk and the
// catalog must agree, so nothing is offered before its art exists.
//
// Fails when:
//   - a released layer lacks a file in any tier it declares;
//   - a file exists in a tier the layer does not declare, or is not in the manifest,
//     or its name differs in case from the manifest's;
//   - a file's extension is not its tier's format, or its magic bytes disagree;
//   - a file has no alpha or is animated (PNG must be 8-bit RGBA; WebP must carry alpha
//     and no animation; a simple lossy VP8 file is refused);
//   - a file's pixel size differs from its tier's canvas or recorded trim box;
//   - a trim record lacks a full or mid box, falls outside the canvas, or disagrees with
//     the 2:1 full-to-mid scale; only known layers can have boxes;
//   - two layers share a file id;
//   - the catalog is `ready` while a starter-collection layer is not released;
//   - a production backend file imports the test catalog fixture.
//
//   - the append-only content ledger fails (A-15a, scripts/lib/avatarAssetLedger.mjs);
//   - the whole-catalog weight rules fail (A-17c, scripts/lib/avatarWeightGate.mjs);
//   - the catalog is `ready` without its recorded measurements.
//   - a Bridleway Clothiers storefront piece is not drawable by the catalog, or is on sale
//     before its piece and colors are released (scripts/lib/clothiersStorefrontGate.mjs).
//
// `--append-ledger` adds ledger entries for new files (it never edits or removes one).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { avatarTrimBoxes } from '../../backend/modules/users/rules/avatarTrimBoxes.mjs';
import {
  appendMissingEntries,
  checkLedger,
  ledgerRelPath,
  ledgerText,
  listPublishedFiles,
  parseLedger,
  readLedgerBase,
  resolveBaseRef,
} from '../lib/avatarAssetLedger.mjs';
import { checkAvatarWeights } from '../lib/avatarWeightGate.mjs';
import { checkClothiersStorefront } from '../lib/clothiersStorefrontGate.mjs';
import { isMainScript } from '../preflight/isMainScript.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * An APNG carries an `acTL` chunk before its first `IDAT`. Walks the chunk list from the
 * signature (length, type, data, crc) and stops at the first `IDAT` or `IEND`, or where the
 * buffer ends or a length runs past it.
 */
function pngHasAnimationControl(buffer) {
  let pos = 8;
  while (pos + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('latin1', pos + 4, pos + 8);
    if (type === 'acTL') {
      return true;
    }
    if (type === 'IDAT' || type === 'IEND') {
      return false;
    }
    pos += 12 + length;
  }
  return false;
}

/** @returns {{width: number, height: number, alpha: boolean, animated: boolean, lossySimple: boolean}|null} */
export function readImageHeader(buffer, format) {
  if (format === 'png') {
    if (buffer.length < 26 || !buffer.subarray(0, 8).equals(pngSignature)) {
      return null;
    }
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
      alpha: buffer[24] === 8 && buffer[25] === 6,
      animated: pngHasAnimationControl(buffer),
      lossySimple: false,
    };
  }
  if (format === 'webp') {
    if (
      buffer.length < 30 ||
      buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP'
    ) {
      return null;
    }
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const flags = buffer[20];
      return {
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
        alpha: (flags & 0x10) !== 0,
        animated: (flags & 0x02) !== 0,
        lossySimple: false,
      };
    }
    if (chunk === 'VP8L' && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      return {
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
        alpha: ((bits >> 28) & 1) === 1,
        animated: false,
        lossySimple: false,
      };
    }
    return { width: 0, height: 0, alpha: false, animated: false, lossySimple: chunk === 'VP8 ' };
  }
  return null;
}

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

const trimFields = ['x', 'y', 'width', 'height'];
const trimTiers = ['full', 'mid'];

function trimProblem({ trim, tiers }, sizes) {
  if (!trim || typeof trim !== 'object' || Object.keys(trim).length !== trimTiers.length) {
    return 'expected boxes for full and mid only';
  }
  for (const tier of trimTiers) {
    const box = trim[tier];
    if (
      !tiers.includes(tier) ||
      !box ||
      typeof box !== 'object' ||
      Object.keys(box).length !== trimFields.length ||
      !trimFields.every((field) => Number.isInteger(box[field]))
    ) {
      return `expected a declared ${tier} box with integer x, y, width and height`;
    }
    const { x, y, width, height } = box;
    if (
      x < 0 ||
      y < 0 ||
      width <= 0 ||
      height <= 0 ||
      x + width > sizes[tier].width ||
      y + height > sizes[tier].height
    ) {
      return `${tier} box lies outside its canvas or has no area`;
    }
  }
  if (!trimFields.every((field) => trim.full[field] === 2 * trim.mid[field])) {
    return 'each full coordinate and dimension must be twice its mid value';
  }
  return null;
}

/**
 * @returns {string[]} one message per violation; empty when the check passes
 */
export function checkAvatarAssets({
  catalog,
  manifest,
  formats,
  sizes,
  assetRoot,
  backendRoot,
  ledger,
  weights,
  trimBoxes = {},
}) {
  const violations = [];
  const seenIds = new Set();
  const invalidTrim = new Set();
  const expectedByTier = { full: new Map(), mid: new Map(), portrait: new Map() };

  for (const row of manifest) {
    if (seenIds.has(row.fileId)) {
      violations.push(`file id reused: ${row.fileId}`);
    }
    seenIds.add(row.fileId);
    if (Object.hasOwn(row, 'trim')) {
      const problem = trimProblem(row, sizes);
      if (problem) {
        invalidTrim.add(row.fileId);
        violations.push(`invalid trim for ${row.fileId}: ${problem}`);
      }
    }
    for (const tier of row.tiers) {
      expectedByTier[tier].set(`${row.fileId}.${formats[tier]}`, row);
    }
  }

  for (const fileId of Object.keys(trimBoxes)) {
    if (!seenIds.has(fileId)) {
      violations.push(`trim for unknown file id: ${fileId}`);
    }
  }

  for (const row of manifest) {
    if (!row.released) {
      continue;
    }
    for (const tier of row.tiers) {
      const name = `${row.fileId}.${formats[tier]}`;
      if (!fs.existsSync(path.join(assetRoot, tier, name))) {
        violations.push(`released layer ${row.fileId} has no ${tier} file ${name}`);
      }
    }
  }

  for (const tier of Object.keys(expectedByTier)) {
    for (const entry of listFiles(path.join(assetRoot, tier))) {
      if (!entry.isFile()) {
        continue;
      }
      const where = `${tier}/${entry.name}`;
      const row = expectedByTier[tier].get(entry.name);
      if (!row) {
        violations.push(`${where} is not in the manifest for that tier`);
        continue;
      }
      const buffer = fs.readFileSync(path.join(assetRoot, tier, entry.name));
      const header = readImageHeader(buffer, formats[tier]);
      const box = invalidTrim.has(row.fileId) ? undefined : row.trim?.[tier];
      const { width, height } = box ?? sizes[tier];
      if (!header) {
        violations.push(`${where} is not a ${formats[tier]} file (magic bytes disagree)`);
      } else if (header.lossySimple) {
        violations.push(`${where} is a simple lossy WebP with no alpha`);
      } else if (!header.alpha) {
        violations.push(`${where} has no alpha (8-bit RGBA PNG, or WebP with alpha, is required)`);
      } else if (header.animated) {
        violations.push(`${where} is animated`);
      } else if (header.width !== width || header.height !== height) {
        violations.push(
          `${where} is ${header.width}x${header.height}, the ${tier} ${box ? 'trim box' : 'tier'} is ${width}x${height}`
        );
      }
    }
    // A file under a tier folder with an unexpected name is caught above; a stray tier
    // folder is caught here.
  }
  for (const entry of listFiles(assetRoot)) {
    if (!(entry.isDirectory() && Object.hasOwn(expectedByTier, entry.name))) {
      violations.push(`${entry.name} is not a tier folder`);
    }
  }

  if (catalog.ready === true) {
    const lists = [
      'bases',
      'skinTones',
      'eyeColors',
      'hairStyles',
      'hairLengths',
      'hairColors',
      'garmentColors',
    ];
    for (const list of lists) {
      for (const option of catalog[list]) {
        if (!option.released && !option.retired) {
          violations.push(`catalog is ready but ${list} option ${option.id} is not released`);
        }
      }
    }
    for (const id of catalog.starterItems) {
      const piece = catalog.items.find((entry) => entry.id === id);
      if (!piece || !piece.released) {
        violations.push(`catalog is ready but starter item ${id} is not released`);
      }
    }
    for (const row of manifest) {
      const isStarter = row.layer.kind !== 'item' || catalog.starterItems.includes(row.layer.item);
      if (isStarter && !row.released) {
        violations.push(`catalog is ready but layer ${row.fileId} is not released`);
      }
    }
  }

  if (ledger) {
    violations.push(
      ...checkLedger({
        text: ledger.text,
        published: listPublishedFiles(assetRoot),
        base: ledger.base,
      })
    );
  }

  if (weights) {
    if (invalidTrim.size === 0) {
      violations.push(
        ...checkAvatarWeights({ catalog, manifest, formats, sizes, assetRoot, ...weights })
      );
    }
    if (
      catalog.ready === true &&
      (!Number.isInteger(weights.measurements?.measuredListLayers) ||
        !weights.measurements?.measuredSwitchFigure)
    ) {
      violations.push(
        'catalog is ready but its measurements (list layers, switch figure) are not recorded'
      );
    }
  }

  if (backendRoot) {
    for (const file of walkProduction(backendRoot, [])) {
      if (fs.readFileSync(file, 'utf8').includes('avatarTestCatalog')) {
        violations.push(
          `production file imports the avatar test catalog: ${path.relative(backendRoot, file)}`
        );
      }
    }
  }
  return violations;
}

async function main() {
  const rules = path.join(repoRoot, 'backend', 'modules', 'users', 'rules');
  const { avatarCatalog } = await import(pathToFileURL(path.join(rules, 'avatarCatalog.mjs')));
  const { avatarAssetManifest, avatarTierFormats, avatarTierSizes, avatarMeasurements } =
    await import(pathToFileURL(path.join(rules, 'avatarAssetManifest.mjs')));
  const assetRoot = path.join(repoRoot, 'frontend', 'public', 'images', 'avatar');
  const ledgerPath = path.join(repoRoot, ledgerRelPath);
  const ledgerCurrent = fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8') : null;

  if (process.argv.includes('--append-ledger')) {
    const parsed = ledgerCurrent === null ? { ok: true, files: {} } : parseLedger(ledgerCurrent);
    if (!parsed.ok) {
      console.error(`check-avatar-assets: the ledger ${parsed.why}; not touched`);
      process.exit(1);
    }
    const next = appendMissingEntries(parsed.files, listPublishedFiles(assetRoot));
    fs.writeFileSync(ledgerPath, ledgerText(next));
    console.log(`check-avatar-assets: ledger has ${Object.keys(next).length} entries`);
    return;
  }

  const violations = checkAvatarAssets({
    catalog: avatarCatalog,
    manifest: avatarAssetManifest(avatarCatalog, avatarTierFormats),
    formats: avatarTierFormats,
    sizes: avatarTierSizes,
    assetRoot,
    backendRoot: path.join(repoRoot, 'backend'),
    ledger: {
      text: ledgerCurrent,
      base: readLedgerBase({ repoRoot, baseRef: resolveBaseRef({ repoRoot }) }),
    },
    weights: { measurements: avatarMeasurements },
    trimBoxes: avatarTrimBoxes,
  });
  const { clothiersStorefront } = await import(
    pathToFileURL(
      path.join(
        repoRoot,
        'backend',
        'modules',
        'economy',
        'clothiers',
        'services',
        'clothiersStorefront.mjs'
      )
    )
  );
  violations.push(
    ...checkClothiersStorefront({ catalog: avatarCatalog, storefront: clothiersStorefront })
  );
  if (violations.length > 0) {
    console.error('check-avatar-assets: FAIL');
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }
}

if (isMainScript(import.meta.url)) {
  await main();
}

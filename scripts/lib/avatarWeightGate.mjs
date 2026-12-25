// Whole-catalog weight gate (Equoria-e31ko.1; design draft A-17c). Pure given the catalog,
// the manifest and the byte sizes of the released files on disk. Every released file
// belongs to exactly one layer group; the sums below bound what any valid avatar, or any
// 100 avatars in a list, can transfer or decode.
//
// Assumptions this code makes explicit (the draft leaves them to the art pipeline):
//   - "list tier" is `portrait`; the heavy tiers are `mid` and `full`.
//   - hair, eyes, brows and coloured garment parts are tinted (mask plus fill), except
//     garment details. A row marked sharedMaskDecode: true needs just one decode.
//   - decoded size is width x height x 4 from the tier size, or from `row.trim[tier]` when the
//     manifest records a trim box.
//   - the heaviest figure per base ignores compatibility rules and hidden layers, which
//     only remove layers (an upper bound, as the draft states).

import fs from 'node:fs';
import path from 'node:path';

const KB = 1024;
const MiB = 1024 * 1024;

/** The draft's limits (A-17c). Tests pass smaller decoded limits to keep fixtures tiny. */
export const avatarWeightLimits = Object.freeze({
  listTransferBytes: 2.5 * MiB,
  listOptionBytes: 50 * KB,
  midOptionBytes: 300 * KB,
  fullOptionBytes: 1.5 * MiB,
  midFigureTransferBytes: 900 * KB,
  fullFigureTransferBytes: 3 * MiB,
  midFigureDecodedBytes: 32 * MiB,
  fullFigureDecodedBytes: 96 * MiB,
  midPairDecodedBytes: 30.5 * MiB,
  fullPairDecodedBytes: 102 * MiB,
  listAvatars: 100,
});

const knownKinds = new Set(['body', 'eyes', 'brows', 'hair', 'item']);

function groupOf(row, slotOfItem) {
  const { kind } = row.layer;
  if (!knownKinds.has(kind)) {
    return null;
  }
  if (kind === 'hair') {
    return `hair.${row.layer.part}`;
  }
  if (kind === 'item') {
    return `item.${slotOfItem.get(row.layer.item) ?? 'unknown'}.${row.layer.part}`;
  }
  return kind;
}

const unitOf = (row) => JSON.stringify({ ...row.layer, part: undefined });

/**
 * @param {object} args
 * @param {object} args.catalog
 * @param {Array} args.manifest rows from avatarAssetManifest
 * @param {Record<string,string>} args.formats tier -> file extension
 * @param {Record<string,{width:number,height:number}>} args.sizes tier pixel sizes
 * @param {string} args.assetRoot
 * @param {{measuredListLayers: number|null, measuredSwitchFigure: object|null}} args.measurements
 * @param {object} [args.limits]
 * @returns {string[]} violations
 */
export function checkAvatarWeights({
  catalog,
  manifest,
  formats,
  sizes,
  assetRoot,
  measurements,
  limits = avatarWeightLimits,
}) {
  const violations = [];
  const slotOfItem = new Map(catalog.items.map((piece) => [piece.id, piece.slot]));
  const itemById = new Map(catalog.items.map((piece) => [piece.id, piece]));

  const released = [];
  for (const row of manifest) {
    if (!row.released) {
      continue;
    }
    const group = groupOf(row, slotOfItem);
    if (group === null) {
      violations.push(
        `weight R0: released layer ${row.fileId} belongs to no group (kind ${row.layer.kind})`
      );
      continue;
    }
    const files = {};
    for (const tier of row.tiers) {
      const file = path.join(assetRoot, tier, `${row.fileId}.${formats[tier]}`);
      files[tier] = fs.existsSync(file) ? fs.statSync(file).size : 0;
    }
    const piece = row.layer.kind === 'item' ? itemById.get(row.layer.item) : null;
    const tinted =
      row.layer.kind === 'hair' ||
      row.layer.kind === 'eyes' ||
      row.layer.kind === 'brows' ||
      Boolean(piece && piece.colors.length > 0 && row.layer.part !== 'detail');
    released.push({ row, group, base: row.layer.base, files, tinted, unit: unitOf(row) });
  }
  if (released.length === 0) {
    return violations;
  }

  const decodedOf = (entry, tier) => {
    const box = entry.row.trim?.[tier] ?? sizes[tier];
    const once = box.width * box.height * 4;
    return entry.tinted && entry.row.sharedMaskDecode !== true ? once * 2 : once;
  };
  const bases = [...new Set(released.map((entry) => entry.base))];
  const groups = [...new Set(released.map((entry) => entry.group))];

  // (a) List transfer bound: each group's heaviest N file sets at the list tier, both bases together.
  let listBound = 0;
  for (const group of groups) {
    const weights = released
      .filter((entry) => entry.group === group && entry.row.tiers.includes('portrait'))
      .map((entry) => entry.files.portrait)
      .sort((a, b) => b - a)
      .slice(0, limits.listAvatars);
    listBound += weights.reduce((sum, bytes) => sum + bytes, 0);
  }
  if (listBound > limits.listTransferBytes) {
    violations.push(
      `weight (a): ${limits.listAvatars} avatars could transfer ${listBound} bytes at the list tier, over ${limits.listTransferBytes}`
    );
  }

  // (b) Layers per avatar at the list tier, against the recorded measurement.
  let listLayers = 0;
  for (const base of bases) {
    const count = new Set(
      released
        .filter((entry) => entry.base === base && entry.row.tiers.includes('portrait'))
        .map((entry) => entry.group)
    ).size;
    listLayers = Math.max(listLayers, count);
  }
  const measuredLayers = measurements?.measuredListLayers;
  if (!Number.isInteger(measuredLayers)) {
    violations.push('weight (b): measuredListLayers is not recorded in the manifest measurements');
  } else if (listLayers > measuredLayers) {
    violations.push(
      `weight (b): an avatar can wear ${listLayers} list-tier layers, over the measured ${measuredLayers}`
    );
  }

  // (c) Per-option weight, per base: all of an option's layer files, per tier.
  const optionLimits = {
    portrait: limits.listOptionBytes,
    mid: limits.midOptionBytes,
    full: limits.fullOptionBytes,
  };
  const perUnit = new Map();
  for (const entry of released) {
    const key = entry.unit;
    const sums = perUnit.get(key) ?? { portrait: 0, mid: 0, full: 0 };
    for (const tier of Object.keys(optionLimits)) {
      sums[tier] += entry.files[tier] ?? 0;
    }
    perUnit.set(key, sums);
  }
  for (const [key, sums] of perUnit) {
    for (const [tier, max] of Object.entries(optionLimits)) {
      if (sums[tier] > max) {
        violations.push(
          `weight (c): option ${key} weighs ${sums[tier]} bytes at the ${tier} tier, over ${max}`
        );
      }
    }
  }

  // (d) Heaviest whole figure per base and tier, then (e) the pair and (f) the record.
  const figure = {};
  for (const base of bases) {
    for (const tier of ['mid', 'full']) {
      let transfer = 0;
      let decoded = 0;
      for (const group of groups) {
        const options = released.filter(
          (entry) => entry.base === base && entry.group === group && entry.row.tiers.includes(tier)
        );
        transfer += Math.max(0, ...options.map((entry) => entry.files[tier]));
        decoded += Math.max(0, ...options.map((entry) => decodedOf(entry, tier)));
      }
      figure[`${base}|${tier}`] = decoded;
      const transferMax =
        tier === 'mid' ? limits.midFigureTransferBytes : limits.fullFigureTransferBytes;
      const decodedMax =
        tier === 'mid' ? limits.midFigureDecodedBytes : limits.fullFigureDecodedBytes;
      if (transfer > transferMax) {
        violations.push(
          `weight (d): the heaviest ${base} figure transfers ${transfer} bytes at ${tier}, over ${transferMax}`
        );
      }
      if (decoded > decodedMax) {
        violations.push(
          `weight (d): the heaviest ${base} figure decodes to ${decoded} bytes at ${tier}, over ${decodedMax}`
        );
      }
    }
  }
  for (const tier of ['mid', 'full']) {
    const pair = bases.reduce((sum, base) => sum + figure[`${base}|${tier}`], 0);
    const pairMax = tier === 'mid' ? limits.midPairDecodedBytes : limits.fullPairDecodedBytes;
    if (pair > pairMax) {
      violations.push(
        `weight (e): both bases decoded at ${tier} come to ${pair} bytes, over ${pairMax}`
      );
    }
  }
  const recorded = measurements?.measuredSwitchFigure;
  if (!recorded || typeof recorded !== 'object') {
    violations.push(
      'weight (f): measuredSwitchFigure is not recorded in the manifest measurements'
    );
  } else {
    for (const base of bases) {
      for (const tier of ['mid', 'full']) {
        const value = recorded[base]?.[tier];
        if (!Number.isFinite(value)) {
          violations.push(`weight (f): measuredSwitchFigure has no ${base} ${tier} value`);
        } else if (figure[`${base}|${tier}`] > value) {
          violations.push(
            `weight (f): the ${base} figure at ${tier} decodes to ${figure[`${base}|${tier}`]} bytes, over the recorded ${value}; re-run the heaviest switch and re-record it`
          );
        }
      }
    }
  }
  return violations;
}

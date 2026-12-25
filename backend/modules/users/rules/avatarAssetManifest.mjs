/**
 * Avatar asset manifest (Equoria-e31ko.1; design draft A-05b, A-09, A-14, A-15).
 *
 * Derives, from the catalog, every layer file the art pipeline must deliver: one row
 * per painted layer with an opaque file id and the tiers it is exported in. The file
 * id is a hash of the layer's catalog ids, so it never changes while the ids do not
 * and carries no meaning in a public path. The doctrine check
 * `scripts/doctrine-checks/check-avatar-assets.mjs` compares this manifest with the
 * files under `frontend/public/images/avatar/<tier>/`.
 *
 * Runtime format per tier is PNG until B2 measures PNG against WebP (A-14); moving a
 * tier to another format means new file ids for every file in it.
 */

import { createHash } from 'node:crypto';
import { avatarCatalog, avatarSlots } from './avatarCatalog.mjs';
import { avatarTrimBoxes } from './avatarTrimBoxes.mjs';

export const avatarTierFormats = Object.freeze({ full: 'png', mid: 'png', portrait: 'png' });

/** Untrimmed canvas size for each tier (A-05a). */
export const avatarTierSizes = Object.freeze({
  full: Object.freeze({ width: 1024, height: 1536 }),
  mid: Object.freeze({ width: 512, height: 768 }),
  portrait: Object.freeze({ width: 192, height: 192 }),
});

/**
 * What the last art measurement recorded (design A-17c (b) and (f)). Written by the
 * bead that runs the measurement (B2 for the pilot, B7 for the complete catalog), never
 * guessed: the weight gate fails a ready catalog while these are null.
 * `measuredSwitchFigure` is { <baseId>: { mid: bytes, full: bytes } } of decoded size.
 */
export const avatarMeasurements = Object.freeze({
  measuredListLayers: null,
  measuredSwitchFigure: null,
});

export const avatarAssetUrlRoot = '/images/avatar';

const headTiers = Object.freeze(['full', 'mid', 'portrait']);
const bodyTiers = Object.freeze(['full', 'mid']);
const slotTiers = new Map(avatarSlots.map(entry => [entry.slot, entry.tiers]));

const fileIdOf = key => `l${createHash('sha256').update(key).digest('hex').slice(0, 14)}`;

/**
 * @param {object} [catalog]
 * @param {Record<string,string>} [formats]
 * @param {Record<string, {full: object, mid: object}>} [trimBoxes]
 * @returns {Array<{fileId: string, layer: object, tiers: readonly string[], released: boolean, paths: Record<string,string>, trim?: {full: object, mid: object}}>}
 */
export function avatarAssetManifest(
  catalog = avatarCatalog,
  formats = avatarTierFormats,
  trimBoxes = avatarTrimBoxes,
) {
  const rows = [];
  const add = (layer, tiers, released) => {
    const key = Object.values(layer).join('|');
    const fileId = fileIdOf(key);
    const paths = {};
    for (const tier of tiers) {
      paths[tier] = `${avatarAssetUrlRoot}/${tier}/${fileId}.${formats[tier]}`;
    }
    rows.push({
      fileId,
      layer,
      tiers,
      released: Boolean(released),
      paths,
      ...(Object.hasOwn(trimBoxes, fileId) ? { trim: trimBoxes[fileId] } : {}),
    });
  };
  const isOut = option => option.released === true;

  for (const base of catalog.bases) {
    for (const tone of catalog.skinTones) {
      add({ kind: 'body', base: base.id, tone: tone.id }, headTiers, isOut(base) && isOut(tone));
    }
    add({ kind: 'eyes', base: base.id }, headTiers, isOut(base));
    add({ kind: 'brows', base: base.id }, headTiers, isOut(base));
    for (const style of catalog.hairStyles) {
      for (const length of catalog.hairLengths) {
        for (const part of length.parts) {
          add(
            { kind: 'hair', base: base.id, style: style.id, length: length.id, part },
            headTiers,
            isOut(base) && isOut(style) && isOut(length),
          );
        }
      }
    }
    for (const piece of catalog.items) {
      for (const part of piece.parts) {
        add(
          { kind: 'item', base: base.id, item: piece.id, part },
          slotTiers.get(piece.slot) ?? bodyTiers,
          isOut(base) && isOut(piece),
        );
      }
    }
  }
  return rows;
}

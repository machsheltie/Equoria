/**
 * Crest asset manifest (Equoria-e31ko.2; design draft CD-08, CA-06a, CA-08, CA-15).
 *
 * Maps every crest catalog piece to the layer files that paint it: one row per layer
 * with an opaque six-character file id, the tiers it is exported in, and whether it is
 * released. The rows cover exactly the layers `crestArtNeeded()` lists (the workshop
 * painting is a page asset, not a tiered layer, so it is not here). The file id is a
 * hash of the layer's catalog ids, so it never changes while the ids do and carries no
 * meaning in a public path; a changed layer gets a new catalog id and so a new file id
 * (a published file is never overwritten, CA-08). The doctrine check
 * `scripts/doctrine-checks/check-crest-assets.mjs` compares this manifest with the files
 * under `frontend/public/images/crest/<tier>/`.
 *
 * Runtime format per tier is PNG until the art pilot (CB2) measures PNG against WebP
 * (CA-10); moving a tier to another format means new file ids for every file in it.
 */

import { createHash } from 'node:crypto';
import { crestCatalog, crestTierSizes } from './crestCatalog.mjs';

export { crestTierSizes };

export const crestTierFormats = Object.freeze({ full: 'png', mid: 'png', badge: 'png' });

export const crestAssetUrlRoot = '/images/crest';

const crestTiers = Object.freeze(['full', 'mid', 'badge']);
const bannerTiers = Object.freeze(['full', 'mid']);
const detailTiers = Object.freeze(['full', 'mid']);

const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';

/** Six lowercase letters or digits from the layer's key (CD-06a format, its own namespace). */
function fileIdOf(key) {
  const digest = createHash('sha256').update(`crest-file|${key}`).digest();
  let id = '';
  for (let i = 0; i < 6; i += 1) {
    id += alphabet[digest[i] % alphabet.length];
  }
  return id;
}

/**
 * @param {object} [catalog]
 * @param {Record<string,string>} [formats]
 * @returns {Array<{fileId: string, kind: 'crest'|'banner', layer: Record<string,string>,
 *   tiers: readonly string[], optional: boolean, released: boolean, paths: Record<string,string>}>}
 */
export function crestAssetManifest(catalog = crestCatalog, formats = crestTierFormats) {
  const rows = [];
  const add = (kind, layer, tiers, released, optional = false) => {
    const fileId = fileIdOf(Object.values({ kind, ...layer }).join('|'));
    const paths = {};
    for (const tier of tiers) {
      paths[tier] = `${crestAssetUrlRoot}/${tier}/${fileId}.${formats[tier]}`;
    }
    rows.push({ fileId, kind, layer, tiers, optional, released: Boolean(released), paths });
  };
  const isOut = option => option.released === true;

  const splitPatterns = catalog.fieldPatterns.filter(pattern => pattern.plain !== true);
  for (const shape of catalog.shapes) {
    for (const name of ['field', 'border', 'shade']) {
      add('crest', { name, shape: shape.id }, crestTiers, isOut(shape));
    }
    for (const pattern of splitPatterns) {
      add(
        'crest',
        { name: 'patternMask', shape: shape.id, pattern: pattern.id },
        crestTiers,
        isOut(shape) && isOut(pattern),
      );
    }
  }
  for (const emblem of catalog.emblems) {
    add('crest', { name: 'emblem', emblem: emblem.id }, crestTiers, isOut(emblem));
    // The untinted detail layer is optional (CA-07): an emblem may have none, and it is
    // never exported at the badge tier (CA-11).
    add('crest', { name: 'emblemDetail', emblem: emblem.id }, detailTiers, isOut(emblem), true);
  }
  for (const cut of catalog.bannerCuts) {
    for (const name of ['cloth', 'trim', 'shade', 'hardware']) {
      add('banner', { name, cut: cut.id }, bannerTiers, isOut(cut));
    }
  }
  // The shared "No crest yet" placeholder has no option of its own; it is released
  // with the catalog (CD-14).
  add('crest', { name: 'placeholderShield' }, crestTiers, catalog.ready === true);
  return rows;
}

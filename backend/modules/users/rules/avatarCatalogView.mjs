/**
 * What `GET /avatar/catalog` tells the browser (Equoria-e31ko.1; design draft R-01,
 * D-13).
 *
 * While the catalog is not ready nothing is offered: only the revision and
 * `ready: false`. Once ready, released and not-retired options only, with authored
 * labels, swatches, slot data, compatibility rules and exact asset paths per tier.
 * Built from named keys, so a field added to the catalog stays private until named here.
 */

import { avatarCatalog, avatarDrawOrder, avatarSlots } from './avatarCatalog.mjs';
import { avatarAssetManifest, avatarTierFormats } from './avatarAssetManifest.mjs';

const offered = list => list.filter(entry => entry.released === true && entry.retired !== true);
const plain = entry => ({
  id: entry.id,
  label: entry.label,
  ...(entry.swatch ? { swatch: entry.swatch } : {}),
});

/** Whether the dressing room is open: the profile answer says the same yes or no (Equoria-gjkrh). */
export const isAvatarRoomOpen = (catalog = avatarCatalog) => catalog.ready === true;

export function toClientCatalog(catalog = avatarCatalog, trimBoxes) {
  if (!isAvatarRoomOpen(catalog)) {
    return { assetRevision: catalog.assetRevision, ready: false };
  }
  return {
    assetRevision: catalog.assetRevision,
    ready: true,
    documentVersion: catalog.documentVersion,
    drawOrder: [...avatarDrawOrder],
    tierFormats: { ...avatarTierFormats },
    slots: avatarSlots.map(({ slot, required, tiers }) => ({ slot, required, tiers: [...tiers] })),
    bases: offered(catalog.bases).map(plain),
    skinTones: offered(catalog.skinTones).map(plain),
    eyeColors: offered(catalog.eyeColors).map(plain),
    hairStyles: offered(catalog.hairStyles).map(plain),
    hairLengths: offered(catalog.hairLengths).map(entry => ({
      ...plain(entry),
      parts: [...entry.parts],
    })),
    hairColors: offered(catalog.hairColors).map(plain),
    garmentColors: offered(catalog.garmentColors).map(plain),
    items: offered(catalog.items).map(entry => ({
      ...plain(entry),
      slot: entry.slot,
      colors: [...entry.colors],
      parts: [...entry.parts],
      starter: catalog.starterItems.includes(entry.id),
      ...(typeof entry.overBoots === 'boolean' ? { overBoots: entry.overBoots } : {}),
    })),
    incompatiblePairs: catalog.incompatiblePairs.map(pair => [...pair]),
    defaultLook: catalog.defaultLook,
    assets: avatarAssetManifest(catalog, avatarTierFormats, trimBoxes)
      .filter(row => row.released)
      .map(({ fileId, layer, paths, trim }) => ({ fileId, layer, paths, ...(trim && { trim }) })),
  };
}

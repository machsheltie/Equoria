/**
 * Avatar document validator (Equoria-e31ko.1; design draft D-04, D-05, D-09, D-10,
 * D-13, R-07, R-12).
 *
 * A hand-written recursive check of one avatar document against a catalog: exact
 * shape, released ids of the right kind, colors allowed for each piece, the
 * starter-or-owned rule with ownership by attire entry, incompatible pairs and the
 * 1 KB size of the normalized document. Pure: the caller reads the player's attire
 * entries (inside its User-row-locked transaction) and passes them in.
 *
 * Refusals carry an authored message and never echo the rejected id or key (R-07).
 * On success it returns a freshly built document (never the input object), so no
 * unexpected key can ride along into storage.
 */

import { avatarSlots } from './avatarCatalog.mjs';

export const avatarRefusals = Object.freeze({
  notOpen: "The dressing room isn't open yet",
  unavailable: "That look isn't available",
  colorNotOwned: "You don't own that color yet",
  pieceGone: "You don't have that piece anymore",
  clash: "Those two don't go together",
});

/** Largest stored document, `JSON.stringify` of the normalized object in UTF-8 (D-05). */
export const avatarDocumentMaxBytes = 1024;

const documentKeys = [
  'version',
  'base',
  'skinTone',
  'eyeColor',
  'hairStyle',
  'hairLength',
  'hairColor',
  'outfit',
];
const lookFields = Object.freeze({
  base: 'bases',
  skinTone: 'skinTones',
  eyeColor: 'eyeColors',
  hairStyle: 'hairStyles',
  hairLength: 'hairLengths',
  hairColor: 'hairColors',
});
const slotKeys = ['item', 'color', 'entry'];
const entryIdPattern = /^attire[a-z0-9]{10}$/;

const refuse = reason => ({ ok: false, reason, message: avatarRefusals[reason] });

const isPlainObject = value =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

const hasExactKeys = (value, keys) => {
  if (!isPlainObject(value)) {
    return false;
  }
  const own = Object.keys(value);
  return own.length === keys.length && keys.every(key => Object.hasOwn(value, key));
};

/**
 * An option may be chosen when it is released and not retired. A retired option
 * stays wearable only by a player already wearing it there (D-10).
 */
const isChoosable = (found, wasWorn) =>
  Boolean(found) && found.released === true && (!found.retired || wasWorn);

/**
 * @param {unknown} input the submitted document
 * @param {object} options
 * @param {object} options.catalog the avatar catalog (the real one, or a test fixture)
 * @param {Array<{id: string, itemId: string, color: string}>} [options.ownedEntries] her attire entries
 * @param {object|null} [options.previousDocument] her stored document, for retired options she still wears
 * @returns {{ok: true, document: object} | {ok: false, reason: string, message: string}}
 */
export function validateAvatarDocument(
  input,
  { catalog, ownedEntries = [], previousDocument = null },
) {
  // D-13 / R-03: before the full starter set is released nothing is saved, whatever was sent.
  if (catalog.ready !== true) {
    return refuse('notOpen');
  }
  if (!hasExactKeys(input, documentKeys) || input.version !== catalog.documentVersion) {
    return refuse('unavailable');
  }

  const previous = isPlainObject(previousDocument) ? previousDocument : {};
  const previousOutfit = isPlainObject(previous.outfit) ? previous.outfit : {};
  const document = { version: catalog.documentVersion };

  for (const [field, listName] of Object.entries(lookFields)) {
    const value = input[field];
    if (typeof value !== 'string') {
      return refuse('unavailable');
    }
    const found = catalog[listName].find(entry => entry.id === value);
    if (!isChoosable(found, previous[field] === value)) {
      return refuse('unavailable');
    }
    document[field] = value;
  }

  const outfit = input.outfit;
  if (
    !hasExactKeys(
      outfit,
      avatarSlots.map(s => s.slot),
    )
  ) {
    return refuse('unavailable');
  }

  const owned = new Map(ownedEntries.map(entry => [entry.id, entry]));
  const starter = new Set(catalog.starterItems);
  const colorIds = new Map(catalog.garmentColors.map(entry => [entry.id, entry]));
  const normalizedOutfit = {};
  const worn = [];

  for (const { slot, required } of avatarSlots) {
    const piece = outfit[slot];
    if (piece === null) {
      if (required) {
        return refuse('unavailable');
      }
      normalizedOutfit[slot] = null;
      continue;
    }
    if (
      !hasExactKeys(piece, slotKeys) ||
      typeof piece.item !== 'string' ||
      typeof piece.color !== 'string'
    ) {
      return refuse('unavailable');
    }
    const before = isPlainObject(previousOutfit[slot]) ? previousOutfit[slot] : {};
    const found = catalog.items.find(entry => entry.id === piece.item);
    if (!found || found.slot !== slot || !isChoosable(found, before.item === piece.item)) {
      return refuse('unavailable');
    }
    const color = colorIds.get(piece.color);
    if (!found.colors.includes(piece.color) || !isChoosable(color, before.color === piece.color)) {
      return refuse('unavailable');
    }

    if (piece.entry === null) {
      if (!starter.has(piece.item)) {
        return refuse('unavailable');
      }
    } else {
      if (typeof piece.entry !== 'string' || !entryIdPattern.test(piece.entry)) {
        return refuse('unavailable');
      }
      const entry = owned.get(piece.entry);
      if (!entry) {
        return refuse('pieceGone');
      }
      if (entry.itemId !== piece.item) {
        return refuse('unavailable');
      }
      if (entry.color !== piece.color) {
        return refuse('colorNotOwned');
      }
    }

    normalizedOutfit[slot] = { item: piece.item, color: piece.color, entry: piece.entry };
    worn.push(piece.item);
  }

  for (const [first, second] of catalog.incompatiblePairs) {
    if (worn.includes(first) && worn.includes(second)) {
      return refuse('clash');
    }
  }

  document.outfit = normalizedOutfit;
  if (Buffer.byteLength(JSON.stringify(document), 'utf8') > avatarDocumentMaxBytes) {
    return refuse('unavailable');
  }
  return { ok: true, document };
}

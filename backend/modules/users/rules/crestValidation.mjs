/**
 * Crest document validator (Equoria-e31ko.2; design draft CD-06, CD-07, CD-09, CD-10,
 * CD-11, CD-14, CR-07, CR-12).
 *
 * A hand-written check of one crest document against a catalog: exact keys, version 1,
 * released ids of the right kind, the optional emblem as an id or null, the contrast
 * rule for the text color, and the 1 KB size of the normalized document. Pure: the
 * caller reads her stored crest (inside its User-row-locked transaction) and passes it
 * in as `previousDocument`.
 *
 * Refusals carry an authored message and never echo the rejected id or key (CR-07).
 * On success it returns a freshly built document (never the input object), so no
 * unexpected key (no image, URL or hex color) can ride along into storage.
 *
 * Changing a crest later follows the same rule as changing an avatar (Q-DESK-569), so
 * this validator takes no price and no cost argument.
 */

import { readableTextColors } from './crestContrast.mjs';

export const crestRefusals = Object.freeze({
  notOpen: "The crest workshop isn't open yet",
  unavailable: "That crest isn't available",
  lowContrast: "That text color won't show up on this crest",
  unreadable: "That crest can't be read",
});

/** Largest stored document, `JSON.stringify` of the normalized object in UTF-8 (CD-07). */
export const crestDocumentMaxBytes = 1024;

const documentKeys = [
  'version',
  'shape',
  'fieldPattern',
  'emblem',
  'crestColor',
  'borderColor',
  'textColor',
  'bannerCut',
];

// Document field -> catalog list holding its options.
const choiceFields = Object.freeze({
  shape: 'shapes',
  fieldPattern: 'fieldPatterns',
  crestColor: 'colors',
  borderColor: 'colors',
  textColor: 'colors',
  bannerCut: 'bannerCuts',
});

const refuse = reason => ({ ok: false, reason, message: crestRefusals[reason] });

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
 * An option may be chosen when it is released and not retired. A retired option stays
 * usable only by a player already holding it in that same field (CD-11).
 */
const isChoosable = (found, held) =>
  Boolean(found) && found.released === true && (!found.retired || held);

/**
 * @param {unknown} input the submitted document
 * @param {object} options
 * @param {object} options.catalog the crest catalog (the real one, or a test fixture)
 * @param {object|null} [options.previousDocument] her stored crest, for retired options she still holds
 * @returns {{ok: true, document: object} | {ok: false, reason: string, message: string}}
 */
export function validateCrestDocument(input, { catalog, previousDocument = null }) {
  // CD-14: before the full starter set is released nothing is saved, whatever was sent.
  if (catalog.ready !== true) {
    return refuse('notOpen');
  }
  if (!hasExactKeys(input, documentKeys) || input.version !== catalog.documentVersion) {
    return refuse('unreadable');
  }

  const previous = isPlainObject(previousDocument) ? previousDocument : {};
  const document = { version: catalog.documentVersion };

  for (const field of [
    'shape',
    'fieldPattern',
    'emblem',
    'crestColor',
    'borderColor',
    'textColor',
    'bannerCut',
  ]) {
    const value = input[field];
    if (field === 'emblem' && value === null) {
      document.emblem = null; // "no emblem" is allowed (Q-DESK-563)
      continue;
    }
    if (typeof value !== 'string') {
      return refuse('unavailable');
    }
    const list = field === 'emblem' ? catalog.emblems : catalog[choiceFields[field]];
    const found = list.find(entry => entry.id === value);
    if (!isChoosable(found, previous[field] === value)) {
      return refuse('unavailable');
    }
    document[field] = value;
  }

  // CD-09: the text color must show against the crest color (and the border color when split).
  if (!readableTextColors(catalog, document).includes(document.textColor)) {
    return refuse('lowContrast');
  }

  if (Buffer.byteLength(JSON.stringify(document), 'utf8') > crestDocumentMaxBytes) {
    return refuse('unavailable');
  }
  return { ok: true, document };
}

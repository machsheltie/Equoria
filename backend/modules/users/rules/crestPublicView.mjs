/**
 * Public rendering projection of a crest document (Equoria-e31ko.2; design draft
 * CD-06b, CD-11).
 *
 * What another player may see: the version and the seven choices. The result is built
 * from the allowed keys only (never copy-then-delete), so a key added to the stored
 * document later stays private until this projection names it. A stored document that
 * is not exactly version 1 (for example after a rollback) shows as no crest and is
 * never overwritten except by her own save (CD-11).
 *
 * `retired` carries authored render data (label, and swatch for a color) for each
 * retired part the crest still uses, so it keeps drawing after the option leaves the
 * picker; it is left out when nothing is retired. The catalog never lists retired
 * options for choosing, so nothing retired or unreleased is advertised.
 */

import { crestCatalog } from './crestCatalog.mjs';

const choiceKeys = [
  'shape',
  'fieldPattern',
  'emblem',
  'crestColor',
  'borderColor',
  'textColor',
  'bannerCut',
];

const listFor = Object.freeze({
  shape: 'shapes',
  fieldPattern: 'fieldPatterns',
  emblem: 'emblems',
  crestColor: 'colors',
  borderColor: 'colors',
  textColor: 'colors',
  bannerCut: 'bannerCuts',
});

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * @param {object|null|undefined} document a stored crest document, or null for none
 * @param {object} [catalog] the crest catalog, for the render data of retired parts
 * @returns {object|null}
 */
export function toPublicCrest(document, catalog = crestCatalog) {
  if (!isPlainObject(document) || document.version !== catalog.documentVersion) {
    return null;
  }
  const view = { version: document.version };
  const retired = {};
  for (const key of choiceKeys) {
    const value = document[key] ?? null;
    view[key] = value;
    if (value === null) {
      continue;
    }
    const found = catalog[listFor[key]].find(entry => entry.id === value);
    if (found && found.retired === true) {
      retired[key] = found.swatch
        ? { label: found.label, swatch: found.swatch }
        : { label: found.label };
    }
  }
  if (Object.keys(retired).length > 0) {
    view.retired = retired;
  }
  return view;
}

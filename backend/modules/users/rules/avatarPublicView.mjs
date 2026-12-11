/**
 * Public rendering projection of an avatar document (Equoria-e31ko.1; design draft
 * D-04b).
 *
 * What another player may see: the look and each worn piece's item and color. Every
 * attire entry id is dropped and her owned-attire list is never included. The result
 * is built from the allowed keys only (never copy-then-delete), so a key added to the
 * stored document later stays private until this projection names it.
 */

import { avatarSlots } from './avatarCatalog.mjs';

const lookKeys = ['base', 'skinTone', 'eyeColor', 'hairStyle', 'hairLength', 'hairColor'];

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * @param {object|null|undefined} document a stored avatar document, or null for none
 * @returns {object|null}
 */
export function toPublicAvatar(document) {
  if (!isPlainObject(document)) {
    return null;
  }
  const view = { version: document.version };
  for (const key of lookKeys) {
    view[key] = document[key];
  }
  const outfit = isPlainObject(document.outfit) ? document.outfit : {};
  view.outfit = {};
  for (const { slot } of avatarSlots) {
    const piece = outfit[slot];
    view.outfit[slot] = isPlainObject(piece) ? { item: piece.item, color: piece.color } : null;
  }
  return view;
}

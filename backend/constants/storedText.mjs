/**
 * Typed text that is stored with its special characters escaped: first and last names
 * (registration escapes them) and bios (modules/users/rules/bioText.mjs).
 *
 * Unescape exactly once, where the stored value is read. A value unescaped twice changes a
 * player's own words ("&amp;lt;" must read back as "&lt;", not "<").
 * A name saved unescaped before registration escaped it, and typed as a code, reads as the character.
 */

const escapeCodes = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#x27;',
  '<': '&lt;',
  '>': '&gt;',
  '/': '&#x2F;',
  '\\': '&#x5C;',
  '`': '&#96;',
};
const characters = Object.fromEntries(
  Object.entries(escapeCodes).map(([character, code]) => [code, character]),
);
const specialCharacter = /[&"'<>/\\`]/g;
const escapeCode = /&(?:amp|quot|#x27|lt|gt|#x2F|#x5C|#96);/g;

/** Typed words as they are stored, and safe to put inside HTML. */
export const escapeText = typed => typed.replace(specialCharacter, found => escapeCodes[found]);

/** A stored value as it was typed. A missing value (null, undefined) stays as it is. */
export const readStoredText = stored =>
  typeof stored === 'string' ? stored.replace(escapeCode, code => characters[code]) : stored;

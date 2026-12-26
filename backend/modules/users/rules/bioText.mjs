/**
 * A player's bio, between what they type and what is stored (Equoria-usyx5).
 *
 * It is stored with its special characters escaped, and read back exactly as typed. A player may
 * type anything, `<b>` included: the answers are JSON and the pages show it as text, never as
 * markup, so nothing is removed or refused for looking like code.
 *
 * Bios stored before this change were escaped again on every save that sent back what was read
 * (`&#x27;` became `&amp;#x27;`), so one without the `bioForm` mark is unescaped until it stops
 * changing. One with the mark was escaped exactly once.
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

const unescapeOnce = text => text.replace(escapeCode, code => characters[code]);

/** The settings keys that store a typed bio. */
export const storedBio = typed => ({
  bio: typed.replace(specialCharacter, character => escapeCodes[character]),
  bioForm: 'typed',
});

/** The bio as its player typed it, from their stored settings; '' when there is none. */
export function readBio(settings) {
  const stored = settings?.bio;
  if (typeof stored !== 'string') {
    return '';
  }
  let text = unescapeOnce(stored);
  if (settings.bioForm !== 'typed') {
    let before;
    do {
      before = text;
      text = unescapeOnce(text);
    } while (text !== before);
  }
  return text;
}

/**
 * A player's bio, between what they type and what is stored (Equoria-usyx5).
 *
 * It is stored with its special characters escaped, and read back exactly as typed: the pages show
 * it as text, never as markup. Nothing is removed from it silently; markup and script links are
 * refused.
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

/** A tag opening (`<b`, `</`, `<!`) or a script link. `<3` and `a < b` are neither. */
const markup = /<[a-z!/?]|javascript:/i;

/** What is wrong with the bio a player typed, in words for them, or null. Length is the route's. */
export function bioProblem(typed) {
  return markup.test(typed) ? 'Bio cannot contain HTML tags or script links.' : null;
}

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

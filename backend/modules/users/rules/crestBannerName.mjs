/**
 * The stable name shown on the banner (Equoria-e31ko.2; owner ruling Q-DESK-565, design
 * draft CF-11, CU-06).
 *
 * The stable name box at signup is optional. A player who leaves it blank gets a banner
 * with no name until she names her stable later. The username is never used in its
 * place: this function takes only the stored stable name, so there is no username for
 * it to fall back to.
 *
 * Display cleaning only (the write path, `PUT /auth/profile`, owns what is stored): it
 * drops bidirectional formatting controls, control characters, zero-width characters
 * and the byte-order mark, turns tab and line breaks into spaces, applies Unicode NFC,
 * collapses runs of spaces and trims. A name that is empty after cleaning, or is not
 * text, shows no name.
 */

const isRemovable = code =>
  (code >= 0x00 && code <= 0x08) || // C0 controls except tab and line breaks
  code === 0x0b ||
  code === 0x0c ||
  (code >= 0x0e && code <= 0x1f) ||
  (code >= 0x7f && code <= 0x9f) || // DEL and C1 controls
  code === 0x061c || // bidirectional formatting controls
  code === 0x200e ||
  code === 0x200f ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069) ||
  code === 0x200b || // zero-width space
  code === 0xfeff; // byte-order mark

/**
 * @param {unknown} stableName the stored stable name (`User.settings.stableName`), if any
 * @returns {string|null} the name to draw on the banner, or null for a plain banner
 */
export function bannerStableName(stableName) {
  if (typeof stableName !== 'string') {
    return null;
  }
  const cleaned = Array.from(stableName)
    .filter(character => !isRemovable(character.codePointAt(0)))
    .join('')
    .replace(/[\t\n\r]/g, ' ')
    .normalize('NFC')
    .replace(/ {2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

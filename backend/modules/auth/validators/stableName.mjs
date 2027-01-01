/**
 * The one place a stable name is cleaned and measured (Equoria-e31ko.2; design draft CR-16,
 * owner ruling Q-DESK-565 and the banner's name rules).
 *
 * `normalizeStableName` runs, in this order:
 *   1. remove bidirectional formatting controls (U+061C, U+200E, U+200F, U+202A-U+202E,
 *      U+2066-U+2069), C0 and C1 controls other than tab, line feed and carriage return,
 *      the zero-width space and the byte-order mark (a raw NUL would also 500 the JSONB
 *      write);
 *   2. turn tab, line feed and carriage return into spaces (a name is one line);
 *   3. apply Unicode NFC, after the removals, so a removed character can never leave a
 *      decomposed pair behind;
 *   4. collapse runs of spaces into one;
 *   5. trim.
 *
 * Nothing else is taken out (owner ruling Q-DESK-1265 A): `<`, `>` and code-like words are kept
 * and stored as typed. Whatever shows the name must show it as text; anything that puts it
 * into HTML must use `escapeText` (constants/storedText.mjs).
 *
 * `stableNameLength` then counts Unicode code points (never UTF-16 units), so forty
 * single-code-point emoji fit and a decomposed name is counted after NFC. The controller
 * checks `stableNameMinLength` to `stableNameMaxLength` once, on the normalized name; the
 * route keeps no length rule of its own. Names already stored are never rewritten.
 */

/** Stable-name length bounds (Equoria-kgush), in Unicode code points. */
export const stableNameMinLength = 3;
export const stableNameMaxLength = 40;

/**
 * Cheap refusal bound on the RAW submitted text, in UTF-16 units, checked before any cleaning.
 * A legitimate name is at most 40 code points (80 units) plus a few removable characters, so
 * 200 is comfortably above it; anything longer is refused outright, never truncated, and
 * never walked code point by code point (a 10 MB body would cost CPU and memory first).
 */
export const stableNameRawMaxLength = 200;

const isRemovable = code =>
  (code >= 0x00 && code <= 0x08) || // C0 controls except tab, line feed, carriage return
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
 * @param {unknown} raw the submitted stable name; anything that is not text is refused
 * @returns {string} the cleaned name (it may be empty, also for ill-formed text; the caller's
 *   length check refuses it)
 * @throws {TypeError} when `raw` is not a string
 */
export function normalizeStableName(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('A stable name must be text');
  }
  // A lone surrogate cannot be written to Postgres JSON (it would 500); refuse it as an
  // empty name so the caller's length check gives the same plain refusal as any bad name.
  if (!raw.isWellFormed()) {
    return '';
  }
  const removed = Array.from(raw)
    .filter(character => !isRemovable(character.codePointAt(0)))
    .join('')
    .replace(/[\t\n\r]/g, ' ');
  return removed.normalize('NFC').replace(/ {2,}/g, ' ').trim();
}

/** @param {string} name a normalized stable name @returns {number} its length in code points */
export const stableNameLength = name => Array.from(name).length;

/**
 * How both logs (the audit log and the server log) read a field name before they decide whether
 * its value is private (Equoria-8lbew).
 */

// No real field name comes near this. It also bounds the work: unfolding (NFKD) can make a name
// eighteen times as long, and a request may be 10 MB.
const maxNameLength = 200;

// Controls and formats, marks, spaces, and the letters Unicode itself calls ignorable.
const unseen = /[\p{C}\p{M}\p{Z}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * The name as a reader takes it: letters in another width or style become the plain letter,
 * accents and characters nobody sees go, capitals do not count. A name too long to be a field
 * gives null: treat its value as private.
 */
export function plainFieldName(key) {
  const name = String(key);
  return name.length > maxNameLength
    ? null
    : name.normalize('NFKD').replace(unseen, '').toLowerCase();
}

/**
 * The names inside an address key: `a[code][0]` holds `a`, `code` and `0`. The query parser
 * leaves the brackets in the name once an address is nested too deep for it.
 */
export const bracketedNames = name => name.split(/[[\]]+/).filter(Boolean);

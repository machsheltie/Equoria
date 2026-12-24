/**
 * Every seal brown color name the real namer can produce besides plain "Seal Brown" (Equoria-ivjec).
 *
 * Typed out on purpose, so that a renamed, added or removed name cannot silently follow: sealBrownModifierNames.test.mjs
 * enumerates the real namer and fails on any name that is unlisted here or listed here and no longer produced.
 */
export const sealBrownModifierNames = Object.freeze([
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
]);

/**
 * The names a breed's genes cannot make: the whole list minus the ones it rolls. Each breed coat test types its own
 * rolling names from its seed's genes and gives every name returned here its own never-rolls check.
 */
export function absentSealBrownModifierNames(rollingNames) {
  const unknown = rollingNames.filter(name => !sealBrownModifierNames.includes(name));
  if (unknown.length > 0) {
    throw new Error(`Not a seal brown modifier name of the namer: ${unknown.join(', ')}`);
  }
  return sealBrownModifierNames.filter(name => !rollingNames.includes(name));
}

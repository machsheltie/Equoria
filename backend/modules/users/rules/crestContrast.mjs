/**
 * Crest text-color contrast rule (Equoria-e31ko.2; design draft CF-08, CD-09).
 *
 * The text color draws the emblem and the stable name, so it must stand out against
 * the crest color, and against the border color too when the field is split. The
 * server decides (a client check can be bypassed): a pair passes when its WCAG
 * contrast ratio, computed from the catalog's display hex, is at least 4.5:1 and the
 * pair is not on the catalog's list of pairs the art pilot disproved.
 */

/** WCAG normal-text threshold. */
export const crestMinimumContrast = 4.5;

const channel = value => {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};

function luminance(hex) {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

/** WCAG contrast ratio of two `#RRGGBB` colors, from 1 to 21. */
export function contrastRatio(firstHex, secondHex) {
  const first = luminance(firstHex);
  const second = luminance(secondHex);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const isDisproved = (catalog, textId, backgroundId) =>
  catalog.disprovedTextPairs.some(
    ([text, background]) => text === textId && background === backgroundId,
  );

/**
 * Does `textColor` show on `backgroundColor`? Both are catalog color ids.
 * @returns {boolean}
 */
export function textShowsOn(catalog, textColor, backgroundColor) {
  const text = catalog.colors.find(entry => entry.id === textColor);
  const background = catalog.colors.find(entry => entry.id === backgroundColor);
  if (!text || !background) {
    return false;
  }
  return (
    contrastRatio(text.swatch, background.swatch) >= crestMinimumContrast &&
    !isDisproved(catalog, textColor, backgroundColor)
  );
}

/**
 * Which text colors show on this crest: against the crest color always, and against
 * the border color too when the pattern splits the field. The workshop shows every
 * other color disabled with a reason (CU-04).
 *
 * @param {object} catalog
 * @param {{crestColor: string, borderColor: string, fieldPattern: string}} crest
 * @returns {string[]} color ids, in catalog order
 */
export function readableTextColors(catalog, { crestColor, borderColor, fieldPattern }) {
  const pattern = catalog.fieldPatterns.find(entry => entry.id === fieldPattern);
  const split = Boolean(pattern) && pattern.plain !== true;
  return catalog.colors
    .filter(
      color =>
        textShowsOn(catalog, color.id, crestColor) &&
        (!split || textShowsOn(catalog, color.id, borderColor)),
    )
    .map(color => color.id);
}

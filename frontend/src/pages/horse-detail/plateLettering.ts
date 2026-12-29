/**
 * Fits a horse's name to the brass plate in the stall painting (Equoria-jta8l).
 *
 * The plate is painted, so it cannot grow: a longer name is lettered smaller and
 * on up to three lines, whichever keeps the letters biggest. Sizes are shares of
 * the painting's width (CSS `cqw`), so one answer holds on every screen. The full
 * name is always the page's heading too.
 */

/** The flat part of the plate, in hundredths of the painting's width. */
export const plateWidth = 11;
export const plateHeight = 3;
export const plateLineHeight = 1.05;
const maxLines = 3;

/** How wide a line of Basteleur Moonlight is at most, in units of its size. */
export function widthInEm(line: string): number {
  let width = 0;
  for (const letter of line) {
    if (/[MWmw@%&]/.test(letter)) width += 1.1;
    else if (/[ijl.,:;'!|]/.test(letter)) width += 0.42;
    else if (/[a-z ]/.test(letter)) width += 0.7;
    else if (/[\p{Script=Latin}\d]/u.test(letter)) width += 0.85;
    else width += 1.1;
  }
  return width;
}

/** Every way to break the words into at most `count` lines, in order. */
function arrangements(words: string[], count: number): string[][] {
  const all = [[words.join(' ')]];
  if (count === 1) return all;
  for (let first = 1; first < words.length; first += 1) {
    const line = words.slice(0, first).join(' ');
    for (const rest of arrangements(words.slice(first), count - 1)) all.push([line, ...rest]);
  }
  return all;
}

export function fitPlateName(name: string): { lines: string[]; size: number } {
  let best = { lines: [''], size: 0 };
  for (const lines of arrangements(name.trim().split(/\s+/), maxLines)) {
    const widest = Math.max(...lines.map(widthInEm));
    const size = Math.min(plateWidth / widest, plateHeight / (lines.length * plateLineHeight));
    if (size > best.size) best = { lines, size };
  }
  return best;
}

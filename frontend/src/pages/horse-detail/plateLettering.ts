/**
 * Fits a horse's name to the brass plate in the stall painting (Equoria-jta8l).
 *
 * The plate is painted, so it cannot grow: a longer name is lettered smaller and
 * on up to three lines, whichever keeps the letters biggest. Sizes are shares of
 * the painting's width (CSS `cqw`), so one answer holds on every screen. The full
 * name is always the page's heading too.
 */

/** The flat part of the plate, in hundredths of the painting's width. */
export const plateWidth = 10.4;
export const plateHeight = 2.8;
export const plateLineHeight = 1.05;
const maxLines = 3;

/**
 * The most a letter of Basteleur Moonlight takes, in units of its size, measured
 * from the font. The first group that holds the letter counts; an accent adds no
 * width, and a letter the font lacks is as wide as its size or a little more.
 */
const letterWidths: [RegExp, number][] = [
  [/[ijlIJ .,:;'"!|()-]/, 0.42],
  [/[cefrst]/, 0.57],
  [/[MW@]/, 1.16],
  [/m/, 1.07],
  [/w/, 0.9],
  [/[a-z\d]/, 0.77],
  [/[A-Z]/, 0.95],
];

/** How wide a line of the plate's lettering is at most, in units of its size. */
export function widthInEm(line: string): number {
  return [...line.normalize('NFD').replace(/\p{M}/gu, '')].reduce(
    (width, letter) => width + (letterWidths.find(([group]) => group.test(letter))?.[1] ?? 1.16),
    0
  );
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

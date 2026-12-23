/**
 * Where the head and neck are in a horse's picture, for the arch on its card
 * (Equoria-7ho8q.6.5). Every picture is a whole horse, trimmed close, and stays as
 * it was painted: the arch is a window on part of it (stableCard.css).
 */
export interface ArchCrop {
  /** Head, neck and shoulder as a share of the picture's width. */
  neck: number;
  /** Which way the horse looks. */
  faces: 'left' | 'right';
}

const usualNeck = 0.54;

/** By breed, from the approved pictures (Q-DESK-1108 A). */
const neckByBreed: [folder: string, neck: number][] = [
  ['/images/breeds/abacoBarb/', 0.5],
  ['/images/breeds/abaga/', 0.5],
  ['/images/breeds/abyssinian/', 0.52],
  ['/images/breeds/adaev/', 0.5],
  ['/images/breeds/aegidienberger/', 0.52],
  ['/images/breeds/alterReal/', 0.56],
  ['/images/breeds/american_saddlebred/', 0.6],
  ['/images/breeds/hackneyPony/', 0.6],
  ['/images/breeds/morgan/', 0.55],
];

/** The breed pictures painted looking left; the color pictures all look right. */
const looksLeft = new Set([
  '/images/breeds/cutout/american_bashkir_curly.webp',
  '/images/breeds/cutout/american_cream_draft.webp',
  '/images/breeds/cutout/arabian.webp',
  '/images/breeds/cutout/lusitano.webp',
  '/images/breeds/cutout/morgan.webp',
]);

export function archCrop(src: string): ArchCrop {
  return {
    neck: neckByBreed.find(([folder]) => src.startsWith(folder))?.[1] ?? usualNeck,
    faces: looksLeft.has(src) ? 'left' : 'right',
  };
}

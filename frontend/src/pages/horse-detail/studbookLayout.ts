/**
 * The studbook's places (Equoria-kvaii): the five-generation pedigree tree
 * from GET /horses/:id/pedigree laid out as the classic pedigree chart across
 * both pages of the open book (owner ruling 2026-12-07: the tree uses the
 * whole spread). The left page holds the horse, its parents and grandparents;
 * the right page the great-grandparents to the fifth generation. Generation g
 * has 2^g places; the fifth generation fills one row each, so each page's
 * chart is 32 rows tall and a place in generation g spans 32 / 2^g rows,
 * centred on the two places of its own parents.
 */

import type { HorsePedigreeEntry } from '@/lib/api/horses';

export const studbookGenerationCount = 5;
export const studbookRowCount = 2 ** studbookGenerationCount;

/** Column headings, oldest last. */
export const studbookGenerationNames = [
  'Parents',
  'Grandparents',
  'Great-Grandparents',
  'Fourth Generation',
  'Fifth Generation',
] as const;

/** The left page ends with this generation; the right page holds the rest. */
export const studbookLeftPageLastGeneration = 2;

export type StudbookSide = 'sire' | 'dam';
export type StudbookPage = 'left' | 'right';

export interface StudbookPlace {
  /** The sire/dam path from the horse, e.g. 'sire.dam'. */
  key: string;
  /** 1 = parents … 5 = great-great-great-grandparents. */
  generation: number;
  /** The page of the open book this place is on. */
  page: StudbookPage;
  /** 1-based grid column on that page (the left page's first is the horse). */
  column: number;
  /** 1-based grid row and row span on the chart. */
  rowStart: number;
  rowSpan: number;
  side: StudbookSide;
  /** "Sire's dam": the place named for a screen reader. */
  relation: string;
  /** The recorded horse in this place, or null. */
  entry: HorsePedigreeEntry | null;
  /**
   * True when the horse this place is a parent of is recorded: an empty place
   * then reads "Not recorded". Behind an unrecorded horse the place is a blank
   * line of the register.
   */
  offspringRecorded: boolean;
  /**
   * True when this place's horse fills more than one place in the five
   * generations (same horse id, the rule the inbreeding penalty uses). The
   * ancestors behind a second appearance are that horse's own line and are
   * not marked again.
   */
  repeated: boolean;
}

function relationOf(path: StudbookSide[]): string {
  const words = path.join("'s ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every place of the chart, generation by generation, sire before dam. */
export function studbookPlaces(root: HorsePedigreeEntry): StudbookPlace[] {
  const places: StudbookPlace[] = [];
  // Places whose horse counts toward a repeat: not behind a second appearance.
  const counted = new Map<number, number>([[root.id, 1]]);
  const placeIds: (number | null)[] = [];
  let level: {
    entry: HorsePedigreeEntry | null;
    path: StudbookSide[];
    behindRepeat: boolean;
  }[] = [{ entry: root, path: [], behindRepeat: false }];
  for (let generation = 1; generation <= studbookGenerationCount; generation++) {
    const rowSpan = studbookRowCount / 2 ** generation;
    const next: typeof level = [];
    for (const parent of level) {
      for (const side of ['sire', 'dam'] as const) {
        const path = [...parent.path, side];
        const entry = parent.entry ? parent.entry[side] : null;
        const index = next.length;
        const onLeft = generation <= studbookLeftPageLastGeneration;
        let behindRepeat = parent.behindRepeat;
        let countedId: number | null = null;
        if (entry && !behindRepeat) {
          const times = (counted.get(entry.id) ?? 0) + 1;
          counted.set(entry.id, times);
          countedId = entry.id;
          // A second appearance: the horse's own line behind it is not counted again.
          behindRepeat = times > 1;
        }
        placeIds.push(countedId);
        places.push({
          key: path.join('.'),
          generation,
          page: onLeft ? 'left' : 'right',
          column: onLeft ? generation + 1 : generation - studbookLeftPageLastGeneration,
          rowStart: index * rowSpan + 1,
          rowSpan,
          side,
          relation: relationOf(path),
          entry,
          offspringRecorded: parent.entry !== null,
          repeated: false,
        });
        next.push({ entry, path, behindRepeat });
      }
    }
    level = next;
  }
  places.forEach((place, index) => {
    const id = placeIds[index];
    place.repeated = id !== null && (counted.get(id) ?? 0) > 1;
  });
  return places;
}

/** The names of the horses that fill more than one place, once each, nearest first. */
export function repeatedAncestorNames(places: StudbookPlace[]): string[] {
  const names: string[] = [];
  for (const place of places) {
    if (place.repeated && place.entry && !names.includes(place.entry.name)) {
      names.push(place.entry.name);
    }
  }
  return names;
}

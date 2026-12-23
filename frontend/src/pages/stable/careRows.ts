/**
 * Which horses Tonight's Care names on the stable page, and why (Equoria-7ho8q.6.7;
 * Q-DESK-1108 A). Whether a horse needs care is the shared answer the Needs Care
 * filter gives (horseNeedsCare), and what is due is its care marks (lib/careMarks);
 * this file only chooses and orders.
 */
import type { HorseListItemDto } from '@/lib/api-client';
import { careMarks, type CareKind, type CareMark } from '@/lib/careMarks';
import { isBadHealth } from '@/lib/healthWords';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';

export interface CareRow {
  horse: HorseListItemDto;
  /** The care the row offers. */
  kind: CareKind;
  reason: string;
}

const kinds: readonly CareKind[] = ['fed', 'groomed', 'shod', 'vetted'];

/** How many horses are due each care. One horse can count in several. */
export function careCounts(horses: HorseListItemDto[], now: number): Record<CareKind, number> {
  const counts = { fed: 0, groomed: 0, shod: 0, vetted: 0 };
  for (const horse of horses) {
    for (const mark of careMarks(horse, now)) if (mark.isDue) counts[mark.kind] += 1;
  }
  return counts;
}

interface Waiting {
  horse: HorseListItemDto;
  due: CareMark[];
}

const markOf = ({ due }: Waiting, kind: CareKind) => due.find((mark) => mark.kind === kind);

/** Longest first; care never given comes before any count of days. */
function longestFirst(kind: CareKind) {
  const wait = (each: Waiting) => {
    const mark = markOf(each, kind);
    return mark ? (mark.days ?? Number.MAX_SAFE_INTEGER) : -1;
  };
  return (a: Waiting, b: Waiting) => wait(b) - wait(a);
}

/**
 * The rows, one to a horse: every horse in Bad health, then up to `count` in all with
 * a place kept for each other kind of care before the longest unfed fill the rest.
 * After Bad health they stand as drawn: feeding, grooming, farrier, vet.
 */
export function careRows(horses: HorseListItemDto[], count: number, now: number): CareRow[] {
  const waiting = horses
    .filter((horse) => horseNeedsCare(horse, now))
    .map((horse) => ({
      horse,
      due: careMarks(horse, now).filter((mark) => mark.isDue),
    }));
  const isBad = ({ horse }: Waiting) => isBadHealth(horse.displayedHealth);

  // Vet health is what holds a horse in Bad health, so the vet is always due then
  // (backend/utils/horseHealth.mjs getDisplayedHealth).
  const badRows = waiting
    .filter(isBad)
    .sort(longestFirst('vetted'))
    .map(({ horse, due }): CareRow => {
      const mark = due.find(({ kind }) => kind === 'vetted') ?? due[0];
      return {
        horse,
        kind: mark?.kind ?? 'vetted',
        reason: ['Bad health', mark?.reason].filter(Boolean).join(' · '),
      };
    });

  const others = waiting.filter((each) => !isBad(each));
  const chosen = new Map<Waiting, CareKind>();
  const isFull = () => badRows.length + chosen.size >= count;
  const choose = (each: Waiting | undefined, kind: CareKind) => {
    if (each && !isFull()) chosen.set(each, kind);
  };

  for (const kind of kinds) {
    if (badRows.some((row) => row.kind === kind)) continue;
    const free = others
      .filter((each) => !chosen.has(each) && markOf(each, kind))
      .sort(longestFirst(kind));
    // Rather a horse with no earlier need, whom no other row would name.
    choose(free.find(({ due }) => due[0].kind === kind) ?? free[0], kind);
  }
  for (const kind of kinds) {
    const rest = others
      .filter((each) => !chosen.has(each) && each.due[0]?.kind === kind)
      .sort(longestFirst(kind));
    for (const each of rest) choose(each, kind);
  }

  const otherRows = kinds.flatMap((kind) =>
    [...chosen]
      .filter(([, chosenKind]) => chosenKind === kind)
      .map(([each]) => each)
      .sort(longestFirst(kind))
      .map(
        (each): CareRow => ({ horse: each.horse, kind, reason: markOf(each, kind)?.reason ?? '' })
      )
  );
  return [...badRows, ...otherRows];
}

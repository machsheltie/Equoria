/**
 * What the Almanac on the stable page looks ahead to (Equoria-7ho8q.6.7;
 * Q-DESK-1108 A): foals to come, the farrier's next days and the shows entered.
 * Care already due is Tonight's Care's, not the Almanac's.
 */
import type { HorseListItemDto } from '@/lib/api-client';
import type { StableHomeEnteredShow } from '@/lib/api/stableHome';
import { careMarks, dueDay } from '@/lib/careMarks';
import { gameClockSeconds, gameDayIndex } from '@/lib/gameTime';
import { getPregnancyProgress } from '@/lib/utils/pregnancyChances';

export interface AlmanacLine {
  key: string;
  /** Eastern days from today. */
  days: number;
  what: string;
  detail: string;
}

const lineCount = 5;

/** The Eastern hour the night's shows run. */
const showRunHour = 3;

/**
 * The game day a show runs: the first 3:00 AM Eastern at or after entries close.
 * Mirrors scheduledRunDayIndex in
 * backend/modules/competition/rules/conformationShowRules.mjs.
 */
export function scheduledRunDayIndex(closeDate: Date | string | number): number {
  return gameDayIndex(closeDate) + (gameClockSeconds(closeDate) > showRunHour * 3600 ? 1 : 0);
}

const counted = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

function foalLines(horses: HorseListItemDto[], now: number): AlmanacLine[] {
  return horses.flatMap((horse) => {
    const progress = getPregnancyProgress(horse.inFoalSinceDate, now);
    if (!progress) return [];
    return {
      key: `foal-${horse.id}`,
      days: progress.daysRemaining,
      what: `${horse.name} foals`,
      detail: horse.breed?.name ?? '',
    };
  });
}

function farrierLines(horses: HorseListItemDto[], now: number): AlmanacLine[] {
  const horsesByDay = new Map<number, number>();
  for (const horse of horses) {
    const shod = careMarks(horse, now).find((mark) => mark.kind === 'shod');
    if (!shod || shod.isDue || shod.days === null) continue;
    const days = dueDay.shod - shod.days;
    horsesByDay.set(days, (horsesByDay.get(days) ?? 0) + 1);
  }
  return [...horsesByDay].map(([days, count]) => ({
    key: `farrier-${days}`,
    days,
    what: 'Farrier due',
    detail: counted(count, 'horse', 'horses'),
  }));
}

function showLines(shows: StableHomeEnteredShow[], now: number): AlmanacLine[] {
  return shows.map(({ showId, name, discipline, runDate, horseCount }) => {
    // A show its own night missed runs on the next one.
    const runsFrom = Math.max(new Date(runDate).getTime(), now);
    const days = scheduledRunDayIndex(runsFrom) - gameDayIndex(now);
    const saysKind = name.toLowerCase().includes(discipline.toLowerCase());
    const title = saysKind ? name : `${name}, ${discipline}`;
    return {
      key: `show-${showId}`,
      days,
      // "Today" alone could mean the day entries close.
      what: days <= 1 ? `${title} runs at 3 AM Eastern` : title,
      detail: `${horseCount.toLocaleString()} entered`,
    };
  });
}

/** Up to five lines, soonest first, with at least one of each kind there is. */
export function almanacLines(
  horses: HorseListItemDto[],
  shows: StableHomeEnteredShow[],
  now: number
): AlmanacLine[] {
  const bySoonest = (a: AlmanacLine, b: AlmanacLine) => a.days - b.days;
  const kinds = [foalLines(horses, now), farrierLines(horses, now), showLines(shows, now)].map(
    (lines) => lines.sort(bySoonest)
  );
  const firsts = kinds.flatMap((lines) => lines.slice(0, 1));
  const rest = kinds.flatMap((lines) => lines.slice(1)).sort(bySoonest);
  const kept = new Set([...firsts, ...rest.slice(0, lineCount - firsts.length)]);
  return kinds
    .flat()
    .filter((line) => kept.has(line))
    .sort(bySoonest);
}

/**
 * The words beside a foal on the Progeny tab (Equoria-vdsgk.2; design of 2026-12-22, section 3):
 * its honors, then its one best show result. The server chooses the result (Equoria-vdsgk.1); this
 * only words it. A title winner is never called "Champion": the Conformation ladder uses that word.
 */

import type { ProgenyHonor, ProgenyResult } from '@/lib/api/horses';
import type { HorsePrestigeRank } from '@/lib/api/horsePrestige';
import { formatDate } from '@/lib/formatDate';
import { prestigeRankName, prestigeTypeLabel } from './prestigeWords';

/** Winning one of these is a title; a Qualifier is not. */
const titleEvents = new Set([
  'Championship',
  'Prestige Invitational',
  'Registry Championship',
  'Seasonal Championship',
]);

const places: Record<number, string> = { 1: 'Won', 2: 'Second in', 3: 'Third in' };

const counts = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "Elite rank in Dressage". Always with "rank": "Distinguished" is also a title. */
function rankWords({ showType, discipline, rank }: HorsePrestigeRank): string | null {
  const name = prestigeRankName(rank);
  if (!name) return null;
  return showType !== null && discipline !== null
    ? `${name} rank in ${prestigeTypeLabel({ showType, discipline })}`
    : `${name} rank`;
}

/** Hall of Fame, the Prestige rank, then the Conformation title; null when the foal has none. */
export function progenyHonorsLine({
  hallOfFame,
  rank,
  conformationTitle,
}: ProgenyHonor): string | null {
  const ranked = rank ? rankWords(rank) : null;
  const honors = [
    ...(hallOfFame ? ['Hall of Fame'] : []),
    ...(ranked ? [ranked] : []),
    ...(conformationTitle ? [`Conformation title: ${conformationTitle}`] : []),
  ];
  return honors.length > 0 ? honors.join(' · ') : null;
}

/** "and two more titles", after the title that is named. */
function furtherTitles(count: number): string {
  if (count < 1) return '';
  return `, and ${counts[count] ?? count} more ${count === 1 ? 'title' : 'titles'}`;
}

/** The one best result, with its day on the game clock. */
export function progenyResultLine(result: ProgenyResult): string {
  const { event, showType, discipline, placement, showName } = result;
  const day = formatDate(result.date, { month: 'long', day: 'numeric', year: 'numeric' });

  if (event === null) {
    // An ordinary show is only ever shown for a win; its own name says what it was.
    const what =
      showType === 'conformation'
        ? 'in Conformation'
        : showType === 'parade'
          ? 'the Parade'
          : discipline;
    return `Won ${what} at ${showName}, ${day}`;
  }

  const won = `${places[placement]} the ${discipline} ${event}, ${day}`;
  return placement === 1 && titleEvents.has(event)
    ? `${won}${furtherTitles(result.moreTitles)}`
    : won;
}

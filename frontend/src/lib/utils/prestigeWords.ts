/**
 * The words players read for a horse's Prestige (Equoria-jyf8c.9): the kinds of competition,
 * the titles and the ranks (Equoria-jyf8c.6). The server sends stored codes; one that is not known here is never printed.
 */

import type { HorsePrestigeTitle } from '@/lib/api/horsePrestige';
import { competitionDisciplineLabel } from './training-utils';

interface CompetitionKind {
  showType: string;
  discipline: string;
}

/** Conformation Shows and Parades are one kind each; a ridden show is its discipline. */
export function prestigeTypeLabel({ showType, discipline }: CompetitionKind): string {
  return competitionDisciplineLabel(
    showType === 'conformation' || showType === 'parade' ? showType : discipline
  );
}

/** Q-DESK-766: lowest first. */
const rankNames = new Map([
  ['recognized', 'Recognized'],
  ['accomplished', 'Accomplished'],
  ['distinguished', 'Distinguished'],
  ['elite', 'Elite'],
  ['renowned', 'Renowned'],
  ['legendary', 'Legendary'],
]);

/** Null for no rank, and for one not known here: the page then says nothing about it. */
export function prestigeRankName(rank: string | undefined): string | null {
  return (rank !== undefined && rankNames.get(rank)) || null;
}

/** Q-DESK-772: the events whose first win is a title. */
const titleKinds = new Map([
  ['championship', 'Championship'],
  ['prestigeInvitational', 'Prestige Invitational'],
  ['registryChampionship', 'Registry Championship'],
  ['seasonalChampionship', 'Seasonal Championship'],
]);

/** "Dressage Championship"; an unknown event is still a title, with points in the total. */
export function titleWords(title: CompetitionKind & { eventClass: string }): string {
  return `${prestigeTypeLabel(title)} ${titleKinds.get(title.eventClass) ?? 'title'}`;
}

/**
 * The show a title was won at, for the place beside the title: "week of February 1, 2027" for a
 * show named after its event, which would say the title twice, and otherwise the show's name.
 */
export function titleShowWords(
  title: Pick<HorsePrestigeTitle, 'eventClass' | 'showType' | 'discipline' | 'showName'>
): string {
  const { showName } = title;
  if (!showName) return '—';
  const event = `${titleWords(title)}, `;
  return showName.startsWith(event) ? showName.slice(event.length) : showName;
}

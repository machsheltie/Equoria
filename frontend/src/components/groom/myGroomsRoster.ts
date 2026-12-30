/**
 * My Grooms — the roster arithmetic behind the dashboard.
 *
 * Pure functions over the data MyGroomsDashboard already has: which horses a groom
 * is caring for, what that groom costs this week, and the order the cards appear in.
 * No React, no fetching, no UI decisions.
 *
 * Split out of MyGroomsDashboard.tsx under the file-size ratchet (Equoria-95yrv),
 * which is why it is a module of functions rather than a new component: the card
 * composition is unchanged and no new visual pattern is introduced here.
 */

import type { Groom, GroomAssignment, SalarySummary } from '@/lib/api-client';
import { staffLevelLabel, staffLevelOrder } from '@/lib/staffLevels';

export const groomStarLevelOptions = [
  { value: 'all', label: 'All Levels' },
  ...staffLevelOrder.map((level) => ({ value: level, label: staffLevelLabel(level) })),
];

export const groomSortOptions = [
  { value: 'name', label: 'Name' },
  { value: 'salary', label: 'Weekly fee' },
  { value: 'slots', label: 'Room for horses' },
];

/** Equoria-95yrv: the server publishes the cap; this is the pre-load fallback. */
export const defaultMaxHorsesPerGroom = 20;

/** The horses this groom is currently caring for. */
export function activeAssignmentsFor(
  assignments: GroomAssignment[],
  groomId: number
): GroomAssignment[] {
  return assignments.filter((a) => a.groomId === groomId && a.isActive);
}

/**
 * The weekly fee the server computed for this groom — their star level's price
 * (owner ruling 2026-10-28, q228). Read from the summary rather than recomputed, so the card and the
 * wallet can never disagree. `null` means the summary has not arrived: the surface
 * shows an em dash, never a reassuring zero.
 */
export function feeForGroom(salary: SalarySummary, groomId: number): number | null {
  return salary.breakdown.find((entry) => entry.groomId === groomId)?.weeklyFee ?? null;
}

/**
 * How old this groom is, for the identity chip. Equoria-fby1t, and review F5: "yrs
 * old" rather than "years", because the card's Experience row reads "8 years" a few
 * pixels below and two adjacent year-counts must not read as the same kind of thing.
 * An unknown age says so — it is never rendered as 0.
 */
export function ageLabel(ageYears?: number | null): string {
  return typeof ageYears === 'number' ? `${ageYears} yrs old` : 'Age unknown';
}

/**
 * The roster the player sees: filtered by star level, then ordered by
 * name, by what each groom costs this week, or by how much room they have left.
 */
export function filterAndSortGrooms(
  grooms: Groom[],
  {
    assignments,
    salary,
    starLevelFilter,
    sortBy,
    maxHorses,
  }: {
    assignments: GroomAssignment[];
    salary: SalarySummary;
    starLevelFilter: string;
    sortBy: string;
    maxHorses: number;
  }
): Groom[] {
  return grooms
    .filter((groom) => {
      // Equoria-nawn5: the level filter is the star level.
      if (starLevelFilter !== 'all' && groom.starLevel !== starLevelFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'salary') {
        return (feeForGroom(salary, b.id) ?? 0) - (feeForGroom(salary, a.id) ?? 0);
      }
      if (sortBy === 'slots') {
        const aSlots = maxHorses - activeAssignmentsFor(assignments, a.id).length;
        const bSlots = maxHorses - activeAssignmentsFor(assignments, b.id).length;
        return bSlots - aSlots;
      }
      return 0;
    });
}

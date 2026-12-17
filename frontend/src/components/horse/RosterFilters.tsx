/**
 * RosterFilters — "Refine roster" for the Stable (Equoria-dt49y, Q-DESK-849 A).
 *
 * Five filters narrow the roster: breed, age, health and needs-care,
 * temperament, assigned rider. Discipline strength is deliberately absent (it
 * waits for the ten-stat change). Filters only narrow what is shown; they never
 * act on horses (no multi-select, no batch care). The choices for breed, health,
 * temperament and rider come from the horses and riders the player actually has.
 */

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';

export interface RosterFilterValues {
  breed: string;
  age: string;
  health: string;
  temperament: string;
  rider: string;
}

export const noRosterFilters: RosterFilterValues = {
  breed: '',
  age: '',
  health: '',
  temperament: '',
  rider: '',
};

const noRiderValue = 'none';

const ageOptions = [
  { value: '', label: 'Any age' },
  { value: 'under3', label: 'Under 3' },
  { value: '3to20', label: '3 to 20' },
  { value: '21plus', label: '21 and older' },
];

const healthOptions = [
  { value: '', label: 'Any' },
  { value: 'needsCare', label: 'Needs care' },
  { value: 'cared', label: 'Cared for' },
];

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}

function activeRiderIds(assignments: RiderAssignment[] | undefined, horseId: number): number[] {
  return (assignments ?? [])
    .filter((a) => a.isActive && a.horseId === horseId)
    .map((a) => a.riderId);
}

function ageMatches(ageYears: number, band: string): boolean {
  if (band === 'under3') return ageYears < 3;
  if (band === '3to20') return ageYears >= 3 && ageYears < 21;
  if (band === '21plus') return ageYears >= 21;
  return true;
}

/** Does this horse pass every chosen filter? An empty filter passes everything. */
export function horseMatchesRosterFilters(
  horse: HorseCardData,
  filters: RosterFilterValues,
  assignments: RiderAssignment[] | undefined
): boolean {
  if (filters.breed && horse.breed?.name !== filters.breed) return false;
  if (!ageMatches(horse.ageYears, filters.age)) return false;
  if (filters.health === 'needsCare' && !horseNeedsCare(horse)) return false;
  if (filters.health === 'cared' && horseNeedsCare(horse)) return false;
  if (filters.health.startsWith('status:') && horse.healthStatus !== filters.health.slice(7)) {
    return false;
  }
  if (filters.temperament && horse.temperament !== filters.temperament) return false;
  if (filters.rider) {
    const riders = activeRiderIds(assignments, horse.id);
    if (
      filters.rider === noRiderValue ? riders.length > 0 : !riders.includes(Number(filters.rider))
    )
      return false;
  }
  return true;
}

export function rosterFiltersActive(filters: RosterFilterValues): boolean {
  return Object.values(filters).some(Boolean);
}

interface RosterFiltersProps {
  horses: HorseCardData[];
  assignments: RiderAssignment[] | undefined;
  filters: RosterFilterValues;
  onChange: (filters: RosterFilterValues) => void;
}

export function RosterFilters({ horses, assignments, filters, onChange }: RosterFiltersProps) {
  const breeds = uniqueSorted(horses.map((h) => h.breed?.name));
  const temperaments = uniqueSorted(horses.map((h) => h.temperament));
  const statuses = uniqueSorted(horses.map((h) => h.healthStatus));
  const riders = new Map<number, string>();
  for (const a of assignments ?? []) {
    if (a.isActive && a.riderName) riders.set(a.riderId, a.riderName);
  }
  const set = (key: keyof RosterFilterValues, value: string) =>
    onChange({ ...filters, [key]: value });
  const field = 'grid min-w-40 flex-1 gap-1 text-sm text-role-secondary';

  return (
    <details
      className="px-4 pb-3"
      open={rosterFiltersActive(filters) || undefined}
      data-testid="roster-filters"
    >
      <summary className="cursor-pointer text-sm text-[var(--gold-light)]">Refine roster</summary>
      <div className="mt-3 flex flex-wrap gap-3">
        <label className={field}>
          Breed
          <Select
            value={filters.breed}
            options={[
              { value: '', label: 'Any breed' },
              ...breeds.map((b) => ({ value: b, label: b })),
            ]}
            onChange={(e) => set('breed', e.target.value)}
          />
        </label>
        <label className={field}>
          Age
          <Select
            value={filters.age}
            options={ageOptions}
            onChange={(e) => set('age', e.target.value)}
          />
        </label>
        <label className={field}>
          Health and care
          <Select
            value={filters.health}
            options={[
              ...healthOptions,
              ...statuses.map((s) => ({ value: `status:${s}`, label: `Health: ${s}` })),
            ]}
            onChange={(e) => set('health', e.target.value)}
          />
        </label>
        <label className={field}>
          Temperament
          <Select
            value={filters.temperament}
            options={[
              { value: '', label: 'Any temperament' },
              ...temperaments.map((t) => ({ value: t, label: t })),
            ]}
            onChange={(e) => set('temperament', e.target.value)}
          />
        </label>
        <label className={field}>
          Rider
          <Select
            value={filters.rider}
            options={[
              { value: '', label: 'Any rider' },
              { value: noRiderValue, label: 'No rider assigned' },
              ...[...riders].map(([id, name]) => ({ value: String(id), label: name })),
            ]}
            onChange={(e) => set('rider', e.target.value)}
          />
        </label>
        {rosterFiltersActive(filters) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-end"
            onClick={() => onChange(noRosterFilters)}
          >
            Clear filters
          </Button>
        )}
      </div>
    </details>
  );
}

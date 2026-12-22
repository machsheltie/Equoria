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
import {
  noRiderValue,
  noRosterFilters,
  rosterFiltersActive,
  type RosterFilterValues,
} from '@/lib/rosterOrder';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';

// The rules moved to lib/rosterOrder.ts (Equoria-1sx3d.5).
export { horseMatchesRosterFilters, noRosterFilters, rosterFiltersActive } from '@/lib/rosterOrder';
export type { RosterFilterValues } from '@/lib/rosterOrder';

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

interface RosterFiltersProps {
  horses: HorseCardData[];
  assignments: RiderAssignment[] | undefined;
  filters: RosterFilterValues;
  onChange: (filters: RosterFilterValues) => void;
  /** Whether the choices are open: the page keeps it, so Back can close them. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RosterFilters({
  horses,
  assignments,
  filters,
  onChange,
  open,
  onOpenChange,
}: RosterFiltersProps) {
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
    <details className="px-4 pb-3" open={open} data-testid="roster-filters">
      <summary
        className="cursor-pointer text-sm text-[var(--gold-light)]"
        onClick={(event) => {
          event.preventDefault(); // the page link opens and closes it
          onOpenChange(!open);
        }}
      >
        Refine roster
      </summary>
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

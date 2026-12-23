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
  noRosterFilters,
  rosterFilterOptions,
  rosterFiltersActive,
  type RosterFilterValues,
} from '@/lib/rosterOrder';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';

// The rules moved to lib/rosterOrder.ts (Equoria-1sx3d.5).
export { horseMatchesRosterFilters, noRosterFilters, rosterFiltersActive } from '@/lib/rosterOrder';
export type { RosterFilterValues } from '@/lib/rosterOrder';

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
  const options = rosterFilterOptions(horses, assignments);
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
            options={options.breed}
            onChange={(e) => set('breed', e.target.value)}
          />
        </label>
        <label className={field}>
          Age
          <Select
            value={filters.age}
            options={options.age}
            onChange={(e) => set('age', e.target.value)}
          />
        </label>
        <label className={field}>
          Health and care
          <Select
            value={filters.health}
            options={options.health}
            onChange={(e) => set('health', e.target.value)}
          />
        </label>
        <label className={field}>
          Temperament
          <Select
            value={filters.temperament}
            options={options.temperament}
            onChange={(e) => set('temperament', e.target.value)}
          />
        </label>
        <label className={field}>
          Rider
          <Select
            value={filters.rider}
            options={options.rider}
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

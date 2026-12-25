/**
 * StableTabs — All, Stallions, Mares, Colts, Fillies, Retired, each with its
 * count (Equoria-7ho8q.6.6), from Stacey's approved pictures (Q-DESK-1108 A).
 * One row on a computer; on a phone the count goes under the word, and nothing
 * slides sideways.
 *
 * The counts are always of the whole stable, whatever is filtered. Renders
 * inside <Tabs>, which owns the arrow, Home and End keys.
 */
import React from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { HorseCardData } from '@/lib/api-client';
import { getHorseCategory, type RosterBarn } from '@/lib/rosterOrder';

const tabs: { value: RosterBarn; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'stallions', label: 'Stallions' },
  { value: 'mares', label: 'Mares' },
  { value: 'colts', label: 'Colts' },
  { value: 'fillies', label: 'Fillies' },
  { value: 'retired', label: 'Retired' },
];

export interface StableTabsProps {
  /** The open tab. One of the player's own barns (`custom:<id>`) lights none. */
  barn: string;
  /** Every horse the player has. Undefined until read: counts are a dash, never 0. */
  stable: HorseCardData[] | undefined;
  /** All was pressed. The tabs themselves say nothing when it is the lit one. */
  onPressAll?: () => void;
}

export function StableTabs({ barn, stable, onPressAll }: StableTabsProps) {
  const baseId = React.useId();
  const counts = React.useMemo(() => {
    if (!stable) return null;
    const found: Record<string, number> = { all: stable.length };
    for (const horse of stable) {
      const kind = getHorseCategory(horse);
      found[kind] = (found[kind] ?? 0) + 1;
    }
    return found;
  }, [stable]);
  const openHere = tabs.some(({ value }) => value === barn);

  return (
    <TabsList className="stable-tabs" aria-label="Horse groups">
      {tabs.map(({ value, label }, index) => {
        const count = counts ? (counts[value] ?? 0) : null;
        const countId = `${baseId}-${value}`;
        // With no tab lit, the row still needs one stop for the Tab key.
        const firstStop = !openHere && index === 0 ? { tabIndex: 0 } : {};
        return (
          <TabsTrigger
            key={value}
            value={value}
            className="stable-tabs__tab"
            aria-describedby={countId}
            onClick={value === 'all' ? onPressAll : undefined}
            {...firstStop}
          >
            <span>{label}</span>{' '}
            <span className="stable-tabs__count" aria-hidden="true">
              ({count === null ? '–' : count.toLocaleString()})
            </span>
            {/* Out of the name, so the tab is still "Mares"; read as its description. */}
            <span id={countId} className="stable-spoken" aria-hidden="true">
              {count === null
                ? 'not counted yet'
                : `${count.toLocaleString()} ${count === 1 ? 'horse' : 'horses'}`}
            </span>
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}

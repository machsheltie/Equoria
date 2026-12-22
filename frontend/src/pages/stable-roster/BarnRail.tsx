/**
 * BarnRail — the six automatic barns as one slim rail (Equoria-1sx3d.4;
 * wireframe F2, DESIGN.md "The mobile barn rail retains its shape").
 *
 * Two rows of three on a phone, one row of six from 768 px, the same shape at
 * every scroll position. Renders inside <Tabs>, which owns the arrow, Home and
 * End keys. RosterFrame is its only home.
 */
import React from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';

export type RosterBarn = 'all' | 'mares' | 'stallions' | 'colts' | 'fillies' | 'retired';
export type RosterCounts = Record<RosterBarn, number>;

const rosterBarns: { value: RosterBarn; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mares', label: 'Mares' },
  { value: 'stallions', label: 'Stallions' },
  { value: 'colts', label: 'Colts' },
  { value: 'fillies', label: 'Fillies' },
  { value: 'retired', label: 'Retired' },
];

export function isRosterBarn(barn: string): barn is RosterBarn {
  return rosterBarns.some(({ value }) => value === barn);
}

export interface BarnRailProps {
  /** The open barn. One of the player's own barns lights no fixture here. */
  barn: string;
  /** Null until the horses are known: every count then reads "—", never 0. */
  counts: RosterCounts | null;
}

export function BarnRail({ barn, counts }: BarnRailProps) {
  const baseId = React.useId();
  const openHere = isRosterBarn(barn);

  return (
    <TabsList className="roster-rail" aria-label="Barns">
      {rosterBarns.map(({ value, label }, index) => {
        const count = counts?.[value];
        const countId = `${baseId}-${value}`;
        // With no fixture lit, the rail still needs one stop for the Tab key.
        const firstStop = !openHere && index === 0 ? { tabIndex: 0 } : {};
        return (
          <TabsTrigger
            key={value}
            value={value}
            className="roster-fixture"
            aria-describedby={countId}
            {...firstStop}
          >
            <span className={`roster-emblem roster-emblem--${value}`} aria-hidden="true" />
            <span>
              {value === 'all' && <span className="roster-spoken">View</span>} {label}
            </span>
            {/* Hidden from the name, so the tab is still "Mares"; read as its description. */}
            <span id={countId} className="roster-fixture__count" aria-hidden="true">
              {count === undefined ? '—' : count.toLocaleString()}{' '}
              <span className="roster-spoken">
                {count === undefined ? 'not counted yet' : count === 1 ? 'horse' : 'horses'}
              </span>
            </span>
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}

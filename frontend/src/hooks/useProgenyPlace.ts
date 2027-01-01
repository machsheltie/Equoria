/**
 * Where the player left a horse's Progeny tab (Equoria-0n0c5): the pages asked for and the
 * last foal opened.
 *
 * Kept like the Sale Catalog's place (useCatalogPlace): for each history entry, so Back finds
 * it and a new visit starts at the first 24, and in the query cache, so it is gone when the
 * player signs out. The player's id is in the key too, for a browser that changes hands.
 */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType } from 'react-router';
import { rosterOwner } from '@/lib/rosterPlace';

interface ProgenyPlace {
  cursors: string[];
  openedFoalId?: number;
}

const places = ['progenyPlace'] as const;

export function useProgenyPlace(horseId: number) {
  const client = useQueryClient();
  const { key } = useLocation();
  const isBack = useNavigationType() === 'POP';
  const placeKey = [...places, rosterOwner(), key, horseId];
  const [returned] = useState(() =>
    isBack ? client.getQueryData<ProgenyPlace>(placeKey) : undefined
  );

  const keep = (place: ProgenyPlace) => {
    // Nothing watches a place, so by default it would be dropped after five minutes.
    client.setQueryDefaults(places, { gcTime: Infinity });
    client.setQueryData<ProgenyPlace>(placeKey, place);
  };

  return { returned, keep };
}

/**
 * The horse page's open tab, kept in the page link as `?tab=` so a refresh or a
 * shared link reopens the same tab (Equoria-j37s6, owner ruling Q-DESK-843 A).
 * Overview is the default and is left out of the link. A tab change replaces the
 * history entry, so Back leaves the horse instead of stepping through tabs.
 */
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { TabType } from '@/pages/horse-detail/statHelpers';

const horseTabs: readonly TabType[] = [
  'overview',
  'disciplines',
  'genetics',
  'conformation',
  'gaits',
  'progression',
  'training',
  'show-results',
  'pedigree',
  'progeny',
  'stud-sale',
  'tack',
];

export function useHorseTab(): [TabType, (tab: TabType) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab = horseTabs.find((t) => t === raw) ?? 'overview';
  const setTab = useCallback(
    (next: TabType) => {
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          if (next === 'overview') updated.delete('tab');
          else updated.set('tab', next);
          return updated;
        },
        { replace: true }
      );
    },
    [setParams]
  );
  return [tab, setTab];
}

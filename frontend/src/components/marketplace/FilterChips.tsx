/**
 * The filters the strip has no box for, each a button that takes it away
 * (Equoria-aqxv4.5). The keyboard goes on to the next chip, and after the last one
 * to where `onLastRemoved` puts it.
 */
import { useEffect, useRef } from 'react';
import { catalogChips, withoutChip } from '@/lib/utils/saleCatalogFilters';
import type { CatalogPartProps } from './CatalogModes';

interface FilterChipsProps extends CatalogPartProps {
  onLastRemoved: () => void;
}

export function FilterChips({ filters, onChange, onLastRemoved }: FilterChipsProps) {
  const chips = catalogChips(filters);
  const list = useRef<HTMLUListElement>(null);
  const removed = useRef<{ index: number; count: number } | null>(null);

  useEffect(() => {
    if (!removed.current || chips.length >= removed.current.count) return;
    const left = list.current?.querySelectorAll('button');
    const next = left?.[Math.min(removed.current.index, left.length - 1)];
    removed.current = null;
    if (next) next.focus();
    else onLastRemoved();
  }, [chips.length, onLastRemoved]);

  if (chips.length === 0) return null;
  return (
    <ul className="catalog-chips" ref={list} aria-label="Filters in use">
      {chips.map(({ key, label }, index) => (
        <li key={key}>
          <button
            type="button"
            className="catalog-chips__chip"
            aria-label={`Remove ${label}`}
            onClick={() => {
              removed.current = { index, count: chips.length };
              onChange((before) => withoutChip(before, key));
            }}
          >
            {label} <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

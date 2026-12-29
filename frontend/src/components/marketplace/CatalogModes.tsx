/** The Sale Catalog's four choices: All offers, For sale, At stud, All horses (Q-DESK-1251 A). */
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { catalogModeOf, catalogModes, withCatalogMode } from '@/lib/utils/saleCatalogFilters';
import './saleCatalog.css';

/** Changes the search. Each part changes the search as it is now, not as it was drawn. */
export type ChangeSearch = (
  change: (before: MarketplaceSearchFilters) => MarketplaceSearchFilters
) => void;

export interface CatalogPartProps {
  filters: MarketplaceSearchFilters;
  onChange: ChangeSearch;
}

export function CatalogModes({ filters, onChange }: CatalogPartProps) {
  const chosen = catalogModeOf(filters);
  return (
    <div className="catalog-modes" role="group" aria-label="Show">
      {catalogModes.map(({ mode, label }) => (
        <button
          key={mode}
          type="button"
          className="catalog-modes__mode"
          aria-pressed={mode === chosen}
          onClick={() => onChange((before) => withCatalogMode(before, mode))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
